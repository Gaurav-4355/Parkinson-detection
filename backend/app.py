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

def generate_groq_completion(messages, max_tokens=300, temperature=0.7):
    """Robust Groq completion with model fallback cascade."""
    if not groq_client:
        return None
    models_to_try = [
        "groq/compound-mini",
        "groq/compound",
        "openai/gpt-oss-20b",
        "qwen/qwen3.6-27b",
        "openai/gpt-oss-120b"
    ]
    for model_name in models_to_try:
        try:
            res = groq_client.chat.completions.create(
                model=model_name,
                messages=messages,
                max_tokens=max_tokens,
                temperature=temperature,
                timeout=8.0
            )
            content = res.choices[0].message.content
            if content and content.strip():
                return content.strip()
        except Exception as err:
            print(f"[Groq AI] Model {model_name} notice: {err}", flush=True)
            continue
    return None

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

    if language == 'hindi':
        prompt = f"""आप एक चिकित्सा AI सहायक हैं जो टाइपिंग विश्लेषण (पार्किंसंस स्क्रीनिंग) परिणाम समझा रहे हैं।

टाइपिंग विश्लेषण परिणाम:
- अवस्था: {stage_label}
- जोखिम स्कोर: {score}/100
- न्यूरॉन जोखिम: {neuron_str}
- औसत Key Hold Time (बटन दबाने का समय): {avg_hold:.0f}ms
- औसत Flight Time (बटन के बीच का अंतराल): {avg_flight:.0f}ms
- ताल परिवर्तनशीलता (Rhythm CV): {cv_hold:.2f}

कृपया स्पष्ट और विस्तृत रिपोर्ट हिंदी (देवनागरी) में दें (150 शब्द):
1. **परिणाम विश्लेषण**: इस स्कोर और अवस्था का क्या अर्थ है।
2. **बायोमार्कर संकेत**: hold time और flight time कैसे न्यूरोलॉजिकल बदलाव दर्शाते हैं।
3. **लक्षण**: किन शुरुआती संकेतों (कंपन, जकड़न, छोटे अक्षर लिखना) पर ध्यान दें।
4. **डॉक्टरी सलाह**: न्यूरोलॉजिस्ट से क्या परामर्श लें।"""

    elif language == 'hinglish':
        prompt = f"""Aap ek medical AI assistant hain jo Parkinson's typing screening test explain kar rahe hain. Response friendly Hinglish (Hindi + English mix) mein do.

Typing analysis result:
- Stage: {stage_label}
- Risk Score: {score}/100
- Neurons at risk: {neuron_str}
- Avg Key Hold Time (button press duration): {avg_hold:.0f}ms
- Avg Flight Time (gap between keys): {avg_flight:.0f}ms
- Rhythm variability (CV): {cv_hold:.2f}

Detailed 4-step structured explanation do (150 words max):
1. **Result Breakdown**: Is score aur stage ka exact clinical meaning.
2. **Typing Biomarkers**: Hold time aur flight time gaps kaise motor speed reflect karte hain.
3. **Key Symptoms to Watch**: Tremor, stiffness, slow movement, small handwriting.
4. **Next Steps**: Neurologist consultation and questions to ask."""

    else:
        prompt = f"""You are Charak AI — a medical AI assistant explaining Parkinson's typing rhythm screening results.

Typing analysis result:
- Stage: {stage_label}
- Risk Score: {score}/100
- Neurons at risk: {neuron_str}
- Avg Key Hold Time: {avg_hold:.0f}ms
- Avg Flight Time: {avg_flight:.0f}ms
- Rhythm Variability Index: {cv_hold:.2f}

Provide a comprehensive, professional clinical screening breakdown (150 words max):
1. **Clinical Assessment**: Meaning of Stage ({stage_label}) and Risk Score ({score}/100).
2. **Motor Biomarkers**: How key hold time ({avg_hold:.0f}ms) and flight time ({avg_flight:.0f}ms) relate to dopamine neuron control.
3. **Key Symptoms**: Early physical indicators to monitor (resting tremor, stiffness, micrographia).
4. **Actionable Advice**: Guidance for neurologist evaluation."""

    explanation = generate_groq_completion([{"role": "user", "content": prompt}], max_tokens=350)

    if not explanation:
        # High quality comprehensive local fallback report
        if stage == 0:
            if language == 'hindi':
                explanation = f"**टाइपिंग विश्लेषण रिपोर्ट (स्वस्थ):**\n\n• **परिणाम:** {stage_label} (जोखिम स्कोर: {score}/100)\n• **ताल विश्लेषण:** आपका औसत key hold time {avg_hold:.0f}ms और flight time {avg_flight:.0f}ms बिल्कुल सामान्य है।\n• **स्थिति:** कोई असामान्य मोटर लक्षण नहीं पाए गए हैं।\n• **सलाह:** स्वस्थ जीवनशैली बनाए रखें और नियमित अंतराल पर स्क्रीनिंग करते रहें।"
            elif language == 'hinglish':
                explanation = f"**Typing Rhythm Screening Report (Healthy):**\n\n• **Stage & Score:** {stage_label} (Risk Score: {score}/100)\n• **Motor Timing:** Your average key hold time is {avg_hold:.0f}ms and flight time gap is {avg_flight:.0f}ms — perfectly consistent.\n• **Assessment:** No motor timing degradation detected.\n• **Advice:** Keep an active routine and re-screen periodically."
            else:
                explanation = f"**Typing Rhythm Screening Report (Healthy):**\n\n• **Stage & Score:** {stage_label} (Risk Score: {score}/100)\n• **Biomarkers:** Key hold time ({avg_hold:.0f}ms) and flight time ({avg_flight:.0f}ms) are within healthy baseline parameters.\n• **Assessment:** Sub-second motor execution is smooth and regular.\n• **Recommendation:** Continue healthy lifestyle and routine annual screenings."
        else:
            if language == 'hindi':
                explanation = f"**टाइपिंग विश्लेषण क्लिनिकल रिपोर्ट:**\n\n• **अवस्था व स्कोर:** {stage_label} (जोखिम स्कोर: {score}/100)\n• **बायोमार्कर संकेत:** औसतन key hold time {avg_hold:.0f}ms तथा flight time {avg_flight:.0f}ms दर्ज हुआ है। ताल परिवर्तनशीलता: {cv_hold:.2f}।\n• **लक्षण जिनपर ध्यान दें:** हाथ में हल्का कंपन (resting tremor), मांसपेशियों में जकड़न, चलने की गति धीमी होना, या छोटे अक्षर लिखना (micrographia)।\n• **आगे क्या करें:** घबराएं नहीं। सटीक परामर्श के लिए किसी न्यूरोलॉजिस्ट से मिलें और यह रिपोर्ट उनके साथ साझा करें।"
            elif language == 'hinglish':
                explanation = f"**Typing Analysis Clinical Screening Report:**\n\n• **Stage & Score:** {stage_label} (Risk Score: {score}/100)\n• **Biomarker Metrics:** Average key hold time is {avg_hold:.0f}ms and flight time gap is {avg_flight:.0f}ms. Rhythm variability score is {cv_hold:.2f}.\n• **Symptoms to Watch:** Early hand tremor at rest, muscle stiffness, slowed daily movements, or smaller handwriting.\n• **Next Steps:** Screening metrics suggest rhythm variations. Consult a neurologist for detailed clinical evaluation. Ask doctor: 'Are these motor timing variations age-related or neurological?'"
            else:
                explanation = f"**Typing Analysis Clinical Screening Report:**\n\n• **Stage & Score:** {stage_label} (Risk Score: {score}/100)\n• **Biomarker Metrics:** Average key hold time is {avg_hold:.0f}ms, key flight time gap is {avg_flight:.0f}ms, with a rhythm variability index of {cv_hold:.2f}.\n• **Clinical Meaning:** Timing fluctuations detected in key press & release intervals. In early Parkinson's, dopamine depletion affects sub-second motor timing long before resting tremors occur.\n• **Recommended Action:** Share these screening parameters with a certified neurologist for formal neurological assessment."

    return jsonify({"explanation": explanation}), 200

# ── AI CHAT ──
@app.route('/ai-chat', methods=['POST', 'OPTIONS'])
def ai_chat():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        data         = request.get_json() or {}
        message      = data.get('message', '')
        history      = data.get('history', [])
        test_context = data.get('test_context', None)

        test_info_str = ""
        if test_context:
            stage_l = STAGE_LABELS.get(test_context.get('stage', 0), "Healthy")
            test_info_str = f"""
## Current User Test Metrics (Use this to answer user's questions about their score or timing):
- Stage: {stage_l}
- Risk Score: {test_context.get('risk_score', 'N/A')}/100
- Key Hold Time: {test_context.get('avg_hold', 'N/A')} ms
- Flight Time (Key Gap): {test_context.get('avg_flight', 'N/A')} ms
- Rhythm Variability: {test_context.get('cv_hold', 'N/A')}
"""

        system_prompt = f"""You are Charak AI — an intelligent health companion built into TypeSense, named after Charaka, the father of Indian medicine who wrote the Charaka Samhita.
{test_info_str}
## KEY CONCEPTS IN TYPESENSE (Crucial):
1. **Flight Time (Key Gap)**: This is the time interval (in milliseconds) between releasing one keyboard key and pressing the next key. It measures inter-key motor transition speed. Higher flight time or high flight time variability indicates motor slowness (bradykinesia) in Parkinson's. It has NOTHING to do with airplane flights.
2. **Key Hold Time**: The duration (in milliseconds) a key is held down before releasing it. Longer hold times indicate muscle rigidity/stiffness.
3. **Rhythm Variability**: Consistency of typing rhythm across keystrokes.
4. **Motor Symmetry**: Difference between left and right hand key timing.

## About Parkinson's Disease:
- It is a progressive neurological disorder affecting movement due to dopamine neuron loss.
- Affects 60-80% of dopamine neurons before first tremor appears.
- Early signs: Subtle tremor, stiffness, slow movement, small handwriting (micrographia).

## Your Rules:
- When asked about "flight time" or "hold time", ALWAYS explain it as typing rhythm timing in milliseconds.
- Be friendly, empathetic, clear, and informative.
- Keep responses under 150 words.
- Never diagnose — only educate and guide.
- If asked in Hindi, respond fully in Hindi.
- If asked in English, respond in English.
- Always end with encouragement."""

        messages = [{"role": "system", "content": system_prompt}]
        for h in history[-6:]:
            messages.append(h)
        messages.append({"role": "user", "content": message})

        reply = generate_groq_completion(messages, max_tokens=250)
        
        # Smart context-aware fallback if Groq API is offline/unavailable
        if not reply:
            msg_lower = message.lower()
            if "flight" in msg_lower or "gap" in msg_lower:
                reply = "Flight Time in TypeSense is the gap (in milliseconds) between releasing one key and pressing the next. Increased or irregular flight time is a key early biomarker of motor timing slowness in Parkinson's."
            elif "hold" in msg_lower or "press" in msg_lower:
                reply = "Key Hold Time measures how many milliseconds your finger holds down a key. Longer hold times indicate motor rigidity or stiffness."
            elif "score" in msg_lower or "result" in msg_lower or "stage" in msg_lower:
                reply = "TypeSense scores range from 0 to 100 based on an LSTM neural net trained on MIT NeuroQWERTY. Stage 0 (0-20) is Healthy, Stage 1 (21-45) Early, Stage 2 (46-70) Moderate, Stage 3 (71+) Advanced."
            elif "doctor" in msg_lower or "hospital" in msg_lower or "consult" in msg_lower:
                reply = "Here are 4 questions to ask your neurologist:\n1. Could my typing rhythm variations indicate early motor changes?\n2. Should we conduct a UPDRS motor evaluation?\n3. Do I need a DATscan or neurological MRI?\n4. What lifestyle or physical therapy exercises do you recommend?"
            else:
                reply = "Hello! I am Charak AI, your health companion for TypeSense. You can ask me about typing rhythm tests, flight time, hold time, Parkinson's early detection, or questions to ask your doctor. How can I help you today?"

        return jsonify({"reply": reply})

    except Exception as e:
        traceback.print_exc()
        return jsonify({"reply": "Hello! I am Charak AI. How can I assist you with Parkinson's screening, typing flight times, or TypeSense today?"}), 200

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