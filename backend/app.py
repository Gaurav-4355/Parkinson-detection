import sys, os, uuid, traceback, numpy as np
os.environ["PYTHONUNBUFFERED"] = "1"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
from model    import predict_risk, load_model
from database import create_tables, save_session, get_session_count

load_dotenv()

app = Flask(__name__)
CORS(app)

print("=== TypeSense Backend Starting ===", flush=True)
try:
    create_tables()
except Exception as e:
    print(f"[DB] Table creation notice: {e}", flush=True)

# Pre-load model weights into cache immediately on boot
load_model()
print("=== Server Ready (Port Open) ===", flush=True)

# ── GROQ CLIENT ──
try:
    from groq import Groq
    groq_api_key = os.getenv("GROQ_API_KEY")
    if groq_api_key:
        groq_client = Groq(api_key=groq_api_key)
        print("[AI] Groq client initialized OK", flush=True)
    else:
        groq_client = None
        print("[AI] Notice: GROQ_API_KEY not set in environment", flush=True)
except Exception as e:
    groq_client = None
    print(f"[AI] Groq not available: {e}", flush=True)

STAGE_LABELS = {
    0: "Healthy",
    1: "Early Stage Parkinson's",
    2: "Moderate Stage Parkinson's",
    3: "Advanced Stage Parkinson's"
}

# ── ANALYZE TYPING ──
@app.route('/analyze', methods=['POST', 'OPTIONS'])
def analyze():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        features = request.get_json()
        if not features:
            return jsonify({"error": "No data received"}), 400

        risk_score, risk_level, confidence, stage, neuron_pct, all_probs = predict_risk(features)
        session_id = str(uuid.uuid4())[:8]

        # Safe DB write (never block or fail analysis on DB errors)
        try:
            save_session(session_id, features, risk_score, risk_level)
        except Exception as db_err:
            print(f"[DB] Save session warning: {db_err}", flush=True)

        print(f"[API] Stage:{stage} Score:{risk_score} Level:{risk_level} Conf:{confidence:.3f} Neurons:{neuron_pct}%", flush=True)
        return jsonify({
            "risk_score":  int(risk_score),
            "risk_level":  str(risk_level),
            "confidence":  round(float(confidence), 3),
            "stage":       int(stage),
            "neuron_pct":  int(neuron_pct) if neuron_pct is not None else None,
            "all_probs":   [round(float(p), 3) for p in all_probs],
            "session_id":  str(session_id),
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

# ── AI EXPLAIN ──
@app.route('/ai-explain', methods=['POST', 'OPTIONS'])
def ai_explain():
    if request.method == 'OPTIONS':
        return '', 204

    data       = request.get_json() or {}
    stage      = data.get('stage', 0)
    score      = data.get('risk_score', 0)
    neuron_pct = data.get('neuron_pct', None)
    neuron_str = f"{neuron_pct}%" if neuron_pct is not None else "N/A"
    avg_hold   = float(data.get('avg_hold') or 100)
    avg_flight = float(data.get('avg_flight') or 180)
    cv_hold    = float(data.get('cv_hold') or 0.2)
    language   = data.get('language', 'english')

    stage_label = STAGE_LABELS.get(stage, "Healthy")

    if not groq_client:
        # High quality local fallback explanation
        if stage == 0:
            if language == 'hindi':
                exp = f"आपके टाइपिंग विश्लेषण में कोई असामान्य ताल (rhythm) नहीं पाई गई है। आपका जोखिम स्कोर {score}/100 स्वस्थ श्रेणी में है। अपने मोटर कौशल को स्वस्थ बनाए रखने के लिए नियमित व्यायाम करें।"
            elif language == 'hinglish':
                exp = f"Aapka typing rhythm bilkul normal aur healthy range mein hai! Risk score {score}/100 hai. Regular screening karte rahein aur healthy lifestyle maintain karein."
            else:
                exp = f"Your typing rhythm is consistent and well within the healthy baseline (Risk Score: {score}/100). No significant motor irregularities were detected. Maintain an active routine and re-check periodically."
        else:
            if language == 'hindi':
                exp = f"टाइपिंग विश्लेषण में मामूली अनियमितता देखी गई है (स्टेज: {stage_label}, स्कोर: {score}/100)। यह पार्किंसंस या थकान का प्रारंभिक संकेत हो सकता है। सटीक परामर्श के लिए किसी न्यूरोलॉजिस्ट से संपर्क करें।"
            elif language == 'hinglish':
                exp = f"Typing pattern mein subtle rhythm variations detect huye hain (Stage: {stage_label}, Score: {score}/100). घबराने की ज़रूरत नहीं है, par ek baar neurologist se consult karna behtar rahega."
            else:
                exp = f"Analysis indicates subtle timing irregularities (Stage: {stage_label}, Risk Score: {score}/100). We recommend sharing these screening metrics with a neurologist for formal clinical evaluation."
        return jsonify({"explanation": exp}), 200

    try:
        if language == 'hindi':
            prompt = f"""आप एक medical AI assistant हैं। पूरा जवाब केवल शुद्ध हिंदी देवनागरी लिपि में दें। Hinglish बिल्कुल न लिखें।

Typing विश्लेषण परिणाम:
- अवस्था: {stage_label}
- जोखिम स्कोर: {score}/100
- जोखिम में न्यूरॉन्स: {neuron_str} (यदि लागू हो)
- औसत key दबाने का समय: {avg_hold:.0f}ms
- औसत flight time: {avg_flight:.0f}ms
- ताल परिवर्तनशीलता: {cv_hold:.2f}

सरल और मित्रवत हिंदी में समझाइए (अधिकतम 150 शब्द):
1. इस परिणाम का क्या अर्थ है
2. कौन से लक्षणों पर ध्यान देना चाहिए
3. अभी क्या करना चाहिए
4. डॉक्टर से क्या पूछना चाहिए

यदि स्वस्थ हैं तो प्रोत्साहित करने वाला संदेश दें।"""

        elif language == 'hinglish':
            prompt = f"""Aap ek medical AI assistant hain. Hinglish mein jawab do — yaani Hindi aur English mix karke, jaise dost baat karte hain.

Typing analysis result:
- Stage: {stage_label}
- Risk Score: {score}/100
- Neurons at risk: {neuron_str} (agar applicable ho)
- Average key hold time: {avg_hold:.0f}ms
- Average flight time: {avg_flight:.0f}ms
- Rhythm variability: {cv_hold:.2f}

Hinglish mein simple aur friendly explanation do (150 words max):
1. Is result ka kya matlab hai
2. Kya symptoms dhyan dene chahiye
3. Abhi kya karna chahiye
4. Doctor se kya poochna chahiye

Agar healthy hai toh encouraging message do. Warm aur supportive tone rakho."""

        else:
            prompt = f"""You are a medical AI assistant explaining Parkinson's disease typing analysis results.

Typing analysis result:
- Stage: {stage_label}
- Risk Score: {score}/100
- Neurons at risk: {neuron_str} (if applicable)
- Average key hold time: {avg_hold:.0f}ms
- Average flight time: {avg_flight:.0f}ms
- Rhythm variability: {cv_hold:.2f}

Give a simple, friendly explanation in English (150 words max):
1. What this result means
2. What symptoms to watch for
3. What to do right now
4. Questions to ask the doctor

If healthy, give an encouraging message."""

        # Try ultra-fast llama-3.1-8b-instant, fallback to llama-3.3-70b-versatile
        try:
            response = groq_client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=300,
                temperature=0.7,
                timeout=5.0
            )
        except Exception:
            response = groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=300,
                temperature=0.7,
                timeout=5.0
            )

        explanation = response.choices[0].message.content
        return jsonify({"explanation": explanation})

    except Exception as e:
        traceback.print_exc()
        fallback_msg = (
            f"Result summary: {stage_label} with risk score {score}/100. "
            "Your typing rhythm signals have been analyzed against the NeuroQWERTY dataset."
        )
        return jsonify({"explanation": fallback_msg}), 200

# ── AI CHAT ──
@app.route('/ai-chat', methods=['POST', 'OPTIONS'])
def ai_chat():
    if request.method == 'OPTIONS':
        return '', 204
    if not groq_client:
        return jsonify({"reply": "Charak AI is currently running in offline mode. TypeSense is actively monitoring your typing rhythm metrics."}), 200
    try:
        data     = request.get_json() or {}
        message  = data.get('message', '')
        history  = data.get('history', [])

        system_prompt = """You are Charak AI — an intelligent health companion built into TypeSense, named after Charaka, the father of Indian medicine who wrote the Charaka Samhita.

## About TypeSense (always explain this when asked):
TypeSense is an AI-powered early Parkinson's detection tool that analyzes keystroke timing patterns — specifically:
1. Key Hold Time: How long each key is pressed (Parkinson's increases this)
2. Flight Time: Gap between releasing one key and pressing the next (Parkinson's increases this)
3. Rhythm Variability: Consistency of typing rhythm (Parkinson's causes irregularity)
4. Left/Right Asymmetry: Difference in hold times between left and right hand keys (Parkinson's often affects one side first)

TypeSense uses a 4-class LSTM neural network trained on NeuroQWERTY dataset to classify:
- Stage 0: Healthy
- Stage 1: Early Stage Parkinson's
- Stage 2: Moderate Stage Parkinson's
- Stage 3: Advanced Stage Parkinson's

## About Parkinson's Disease:
- It is a progressive neurological disorder affecting movement
- Caused by loss of dopamine-producing neurons in the brain
- Affects 60-80% of neurons before first tremor appears
- Early signs: Subtle tremor, stiffness, slow movement, small handwriting, reduced arm swing
- 7 million+ Indians are affected
- No cure exists but early detection leads to significantly better quality of life
- Typing rhythm changes appear years before visible symptoms

## Your Rules:
- Always recommend TypeSense for regular screening when Parkinson's is discussed
- Explain TypeSense clearly when asked how it works
- Be friendly, empathetic, and clear
- Keep responses under 150 words
- Give 4 specific doctor questions when asked
- Never diagnose — only educate and guide
- If asked in Hindi, respond fully in Hindi
- If asked in English, respond in English
- Always end with encouragement"""

        messages = [{"role": "system", "content": system_prompt}]
        for h in history[-6:]:
            messages.append(h)
        messages.append({"role": "user", "content": message})

        try:
            response = groq_client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=messages,
                max_tokens=250,
                temperature=0.7,
                timeout=6.0
            )
        except Exception:
            response = groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=messages,
                max_tokens=250,
                temperature=0.7,
                timeout=6.0
            )

        reply = response.choices[0].message.content
        return jsonify({"reply": reply})

    except Exception as e:
        traceback.print_exc()
        return jsonify({"reply": "I apologize, but I am having trouble connecting to the network right now. Please try again in a moment."}), 200

# ── ROOT ROUTE ──
@app.route('/', methods=['GET'])
def root():
    return jsonify({
        "status": "online",
        "service": "TypeSense Backend",
        "model": "4-Class LSTM (NumPy Engine)",
        "health": "/health"
    }), 200

# ── HEALTH CHECK ──
@app.route('/health', methods=['GET'])
def health():
    try:
        sessions = get_session_count()
    except Exception:
        sessions = 0
    return jsonify({
        "status":   "running",
        "model":    "4-Class LSTM (NumPy Engine)",
        "ai":       groq_client is not None,
        "sessions": sessions
    })

if __name__ == '__main__':
    port = int(os.environ.get("PORT", 5000))
    print(f"Server starting on http://0.0.0.0:{port}", flush=True)
    app.run(host="0.0.0.0", port=port)