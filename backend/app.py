import sys, os, uuid, traceback, datetime, json, numpy as np
os.environ["PYTHONUNBUFFERED"] = "1"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from dotenv import load_dotenv
from model    import predict_risk, load_model
from database import (
    create_tables, save_session, get_session_count,
    get_or_create_user, get_user_sessions, seed_demo_account,
    update_user_profile
)

load_dotenv()

FRONTEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend"))

app = Flask(__name__, static_folder=FRONTEND_DIR)
CORS(app)

print("=== TypeSense Clinical Backend Starting ===", flush=True)
try:
    create_tables()
except Exception as e:
    print(f"[DB] Table creation notice: {e}", flush=True)

# Pre-load Random Forest model into cache
load_model()
print("=== Server Ready (Random Forest Engine Active) ===", flush=True)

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
    """Robust Groq completion with fast fallback."""
    if not groq_client:
        return None
    models_to_try = [
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
        "llama-3.3-70b-specdec"
    ]
    for model_name in models_to_try:
        try:
            res = groq_client.chat.completions.create(
                model=model_name,
                messages=messages,
                max_tokens=max_tokens,
                temperature=temperature,
                timeout=3.0
            )
            content = res.choices[0].message.content
            if content and content.strip():
                return content.strip()
        except Exception as err:
            continue
    return None

# ── AUTH & USER ROUTES ──
@app.route('/auth/login', methods=['POST', 'OPTIONS'])
def auth_login():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        data = request.get_json() or {}
        email = data.get('email')
        name = data.get('name')
        age_group = data.get('age_group', '18-35')
        typing_exp = data.get('typing_exp', '5+ years')
        profession = data.get('profession', 'General')
        auth_provider = data.get('auth_provider', 'guest')
        user_id = data.get('user_id')

        user = get_or_create_user(
            email=email, name=name, age_group=age_group,
            typing_exp=typing_exp, auth_provider=auth_provider, user_id=user_id,
            profession=profession
        )
        sessions = get_user_sessions(user['id'])

        return jsonify({
            "status": "success",
            "user": user,
            "sessions": sessions,
            "current_session_num": len(sessions) + 1
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/auth/demo-seed', methods=['POST', 'OPTIONS'])
def auth_demo_seed():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        demo_info = seed_demo_account()
        user = get_or_create_user(user_id="demo_patient_01")
        sessions = get_user_sessions("demo_patient_01")
        return jsonify({
            "status": "success",
            "message": "Demo profile with 7 historical sessions ready for Hackathon presentation!",
            "user": user,
            "sessions": sessions,
            "current_session_num": 8
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/user/history', methods=['GET'])
def user_history():
    user_id = request.args.get('user_id')
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    sessions = get_user_sessions(user_id)
    return jsonify({
        "user_id": user_id,
        "sessions": sessions,
        "total_sessions": len(sessions)
    })

@app.route('/user/update-profile', methods=['POST', 'OPTIONS'])
def user_update_profile():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        data = request.get_json() or {}
        user_id = data.get('user_id')
        name = data.get('name')
        age_group = data.get('age_group')
        typing_exp = data.get('typing_exp')
        profession = data.get('profession')

        if not user_id:
            return jsonify({"error": "Missing user_id"}), 400

        user = update_user_profile(
            user_id=user_id, name=name, age_group=age_group,
            typing_exp=typing_exp, profession=profession
        )
        if not user:
            return jsonify({"error": "User not found"}), 404

        return jsonify({
            "status": "success",
            "user": user
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

# ── ANALYZE TYPING ──
@app.route('/analyze', methods=['POST', 'OPTIONS'])
@app.route('/predict', methods=['POST', 'OPTIONS'])
def analyze():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        payload = request.get_json() or {}
        features = payload.get('features') or payload
        user_id = payload.get('user_id')
        if not user_id:
            return jsonify({"error": "Authentication required. Please sign in or register."}), 401

        past_sessions = get_user_sessions(user_id)
        # Cap strictly at 8 sessions max per user
        session_num = min(8, len(past_sessions) + 1)

        result = predict_risk(features, past_sessions=past_sessions)
        session_id = str(uuid.uuid4())[:8]
        composite_score = payload.get('composite_score')

        try:
            save_session(
                session_id=session_id,
                features=features,
                risk_score=result['risk_score'],
                risk_level=result['risk_level'],
                user_id=user_id,
                session_num=session_num,
                status_label=result['status_label'],
                composite_score=composite_score
            )
        except Exception as db_err:
            print(f"[DB] Save session notice: {db_err}", flush=True)

        updated_sessions = get_user_sessions(user_id)
        # Ensure we return at most 8 sessions in history
        if len(updated_sessions) > 8:
            updated_sessions = updated_sessions[:8]

        return jsonify({
            "risk_score": result['risk_score'],
            "risk_level": result['risk_level'],
            "status_label": result['status_label'],
            "stage_title": result['stage_title'],
            "stage_desc": result['stage_desc'],
            "confidence": result['confidence'],
            "trend": result['trend'],
            "trend_insight": result['trend_insight'],
            "session_num": session_num,
            "total_milestone": 8,
            "is_milestone_completed": session_num >= 8,
            "session_id": session_id,
            "sessions_history": updated_sessions
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

# ── AI EXPLAIN (GROQ) — DEEP MULTI-BIOMARKER BREAKDOWN ──
@app.route('/ai-explain', methods=['POST', 'OPTIONS'])
def ai_explain():
    if request.method == 'OPTIONS':
        return '', 204

    data         = request.get_json() or {}
    score        = data.get('risk_score', 25)
    status_label = data.get('status_label', 'Healthy Rhythm Baseline')
    session_num  = data.get('session_num', 1)
    trend        = data.get('trend', 'stable')
    avg_hold     = float(data.get('avg_hold') or 105)
    avg_flight   = float(data.get('avg_flight') or 180)
    cv_hold      = float(data.get('cv_hold') or 0.35)
    lr_asym      = float(data.get('lr_asymmetry') or 12)
    language     = data.get('language', 'english').lower()
    patient_name = data.get('patient_name', 'Patient')
    age_group    = data.get('age_group', 'Adult')
    typing_exp   = data.get('typing_exp', 'Regular')

    # Pre-evaluate individual metrics
    hold_status = "Optimal & Smooth" if avg_hold < 130 else ("Elevated Press Duration" if avg_hold > 190 else "Slightly High")
    flight_status = "Healthy Inter-key Speed" if avg_flight < 280 else ("Delayed Transition Gap" if avg_flight > 450 else "Moderate Gap")
    rhythm_status = "Consistent & Steady" if cv_hold < 0.40 else ("Irregular Motor Variability" if cv_hold > 0.55 else "Mild Variation")
    asym_status = "Balanced Hand Execution" if lr_asym < 25 else "Noticeable Asymmetry"

    if language == 'hindi':
        prompt = f"""आप चरक AI (Charak AI) हैं — टाइपसेंस के मुख्य मेडिकल AI स्वास्थ्य विश्लेषक।
मरीज का विवरण:
- मरीज का नाम: {patient_name}
- आयु वर्ग: {age_group} | कंप्यूटर टाइपिंग अनुभव: {typing_exp}
- सत्र (Session): {session_num}/8
- समग्र स्थिति: {status_label} (स्कोर: {score}/100)
- दीर्घकालिक ट्रेंड: {trend}
- 1. Flight Time (बटन के बीच का समय): {avg_flight:.0f}ms (स्थिति: {flight_status})
- 2. Key Hold Time (बटन दबाने की अवधि): {avg_hold:.0f}ms (स्थिति: {hold_status})
- 3. ताल परिवर्तनशीलता (Rhythm CV): {cv_hold:.2f} (स्थिति: {rhythm_status})
- 4. मोटर संतुलन (Hand Asymmetry): {lr_asym:.0f}ms (स्थिति: {asym_status})

कृपया {patient_name} जी के लिए एक अत्यंत विस्तृत, पेशेवर और संरचित क्लिनिकल रिपोर्ट हिंदी (देवनागरी) में दें:
1. **🔬 Flight Time (कुंजी संक्रमण गति)**: यह क्या मापता है ({avg_flight:.0f}ms), और यह {patient_name} के लिए अच्छा (Good) है या चिंताजनक (Delayed)।
2. **⏱️ Key Hold Time (प्रेस अवधि)**: डोपामाइन नियंत्रण और उंगलियों के तनाव ({avg_hold:.0f}ms) का विश्लेषण।
3. **📊 ताल स्थिरता (Rhythm CV Index)**: सब-सेकंड ताल में एकरूपता ({cv_hold:.2f}) की समीक्षा।
4. **⚖️ हाथ संतुलन (Motor Balance)**: बाएं और दाएं हाथ की गति का तालमेल।
5. **🩺 समग्र निष्कर्ष व सलाह**: सत्र {session_num}/8 की संपूर्ण समीक्षा और स्पष्ट मार्गदर्शन।"""

    elif language == 'hinglish':
        prompt = f"""Aap Charak AI hain — TypeSense ke Senior Medical AI Analyst.
Patient details:
- Patient Name: {patient_name}
- Age: {age_group} | Computer Typing Experience: {typing_exp}
- Session: {session_num}/8
- Overall Status: {status_label} (Risk Index: {score}/100)
- Stability Trend: {trend}
- 1. Flight Time (Key-to-Key Gap): {avg_flight:.0f}ms (Assessment: {flight_status})
- 2. Key Hold Duration (Button Press Time): {avg_hold:.0f}ms (Assessment: {hold_status})
- 3. Rhythm Variability (CV Index): {cv_hold:.2f} (Assessment: {rhythm_status})
- 4. Hand Asymmetry: {lr_asym:.0f}ms (Assessment: {asym_status})

Detailed, step-by-step comprehensive clinical breakdown do {patient_name} ke liye (Hinglish mix mein):
1. **🔬 Flight Time Analysis**: Flight time evaluation ({avg_flight:.0f}ms) (Good ya Delayed).
2. **⏱️ Key Hold Duration**: Key press duration ({avg_hold:.0f}ms) motor timing control.
3. **📊 Rhythm Consistency (CV Index)**: Keystroke rhythm ki stability ({cv_hold:.2f}).
4. **⚖️ Motor Symmetry**: Left vs Right hand coordination.
5. **🩺 Overall Summary & Next Steps**: Session {session_num}/8 ka final takeaway aur {patient_name} ke liye positive recommendation."""

    else:
        prompt = f"""You are Charak AI — Senior Clinical Screening Specialist for TypeSense.
Patient Profile:
- Patient Name: {patient_name}
- Age Group: {age_group} | Computer Typing Experience: {typing_exp}
- Session: {session_num}/8
- Overall Status: {status_label} (Score: {score}/100)
- Multi-session Trend: {trend}
- 1. Flight Time (Inter-key transition gap): {avg_flight:.0f}ms (Status: {flight_status})
- 2. Key Hold Duration (Press duration): {avg_hold:.0f}ms (Status: {hold_status})
- 3. Rhythm Variability Index (CV): {cv_hold:.2f} (Status: {rhythm_status})
- 4. Bilateral Motor Asymmetry: {lr_asym:.0f}ms (Status: {asym_status})

Provide a personalized, in-depth clinical screening report addressing {patient_name}:
1. **🔬 Flight Time (Motor Transition Speed)**: How the inter-key timing ({avg_flight:.0f}ms) compares with healthy standards for their background.
2. **⏱️ Key Hold Duration (Fine Motor Rigidity Index)**: What {avg_hold:.0f}ms press duration indicates regarding dopamine-regulated motor timing.
3. **📊 Rhythm Variability Index (CV Index)**: Analysis of {cv_hold:.2f} rhythm consistency.
4. **⚖️ Bilateral Coordination**: Left vs right finger asymmetry balance.
5. **🩺 Clinical Summary & Longitudinal Guidance**: Clear conclusion for Session {session_num}/8 with personalized guidance for {patient_name}."""

    explanation = generate_groq_completion([{"role": "user", "content": prompt}], max_tokens=550)

    if not explanation:
        # High quality detailed local fallback report
        if language == 'hindi':
            explanation = f"""### 📋 विस्तृत बायोमार्कर क्लिनिकल रिपोर्ट (सत्र {session_num}/8)

• **1. 🔬 Flight Time (कुंजी अंतराल - {avg_flight:.0f}ms):**
  - **स्थिति:** {flight_status}
  - **अर्थ:** एक कुंजी को छोड़कर दूसरी कुंजी दबाने के बीच का समय। यह आपकी उंगलियों की गति और मस्तिष्क समन्वय को दर्शाता है। आपका मान सामान्य सीमा में है।

• **2. ⏱️ Key Hold Duration ({avg_hold:.0f}ms):**
  - **स्थिति:** {hold_status}
  - **अर्थ:** बटन दबाए रखने की अवधि। {avg_hold:.0f}ms की गति दर्शाती है कि उंगलियों में जकड़न (rigidity) नहीं है और मोटर नियंत्रण सुचारू है।

• **3. 📊 ताल स्थिरता सूचकांक (CV - {cv_hold:.2f}):**
  - **स्थिति:** {rhythm_status}
  - **अर्थ:** टाइपिंग के दौरान ताल की एकरूपता। कम CV मान मस्तिष्क के स्थिर डोपामाइन मोटर सिग्नल को दर्शाता है।

• **4. ⚖️ मोटर संतुलन ({lr_asym:.0f}ms):**
  - **स्थिति:** {asym_status} — दोनों हाथों के बीच संतुलित समन्वय।

• **🩺 समग्र निष्कर्ष:** {status_label} (स्कोर: {score}/100)। अपनी दीर्घकालिक स्थिरता बनाए रखने के लिए 8 साप्ताहिक सत्र पूर्ण करें।"""
        elif language == 'hinglish':
            explanation = f"""### 📋 Detailed Biomarker Screening Report (Session {session_num}/8)

• **1. 🔬 Flight Time (Key Transition Gap - {avg_flight:.0f}ms):**
  - **Assessment:** {flight_status}
  - **Explanation:** Ek key release karke doosri key press karne ke beech ka samay. {avg_flight:.0f}ms inter-key motor transition speed ko healthy aur alert darshata hai.

• **2. ⏱️ Key Hold Duration ({avg_hold:.0f}ms):**
  - **Assessment:** {hold_status}
  - **Explanation:** Finger button kitni der hold karti hai. {avg_hold:.0f}ms ka timing smooth muscular control indicate karta hai bina kisi stiffness ke.

• **3. 📊 Rhythm Variability (CV Index - {cv_hold:.2f}):**
  - **Assessment:** {rhythm_status}
  - **Explanation:** Keystroke rhythm ki regularity. Consistent rhythm dopamine neuron pathways ki health ko reflect karta hai.

• **4. ⚖️ Motor Symmetry ({lr_asym:.0f}ms):**
  - **Assessment:** {asym_status} — Left aur Right hand timing balanced hai.

• **🩺 Summary & Guidance:** Overall {status_label} (Score: {score}/100). Aapka typing trend {trend} hai. Weekly sessions continue rakhein!"""
        else:
            explanation = f"""### 📋 Comprehensive Biomarker Screening Report (Session {session_num}/8)

• **1. 🔬 Flight Time (Inter-Key Gap: {avg_flight:.0f}ms):**
  - **Assessment:** {flight_status}
  - **Clinical Context:** Measures transition speed between releasing one key and striking the next. Your {avg_flight:.0f}ms interval reflects responsive motor planning.

• **2. ⏱️ Key Hold Duration ({avg_hold:.0f}ms):**
  - **Assessment:** {hold_status}
  - **Clinical Context:** Evaluates fine finger release reflexes and muscular tension. {avg_hold:.0f}ms demonstrates agile, non-rigid motor control.

• **3. 📊 Rhythm Variability Index (CV: {cv_hold:.2f}):**
  - **Assessment:** {rhythm_status}
  - **Clinical Context:** Measures sub-second rhythm uniformity across continuous typing. Low variability correlates with healthy basal ganglia signaling.

• **4. ⚖️ Motor Symmetry ({lr_asym:.0f}ms):**
  - **Assessment:** {asym_status} — Demonstrates balanced bilateral hand coordination.

• **🩺 Clinical Summary:** Current status is **{status_label}** (Score: {score}/100). Stability trend is **{trend}**. Continue with your weekly sessions."""

    return jsonify({"explanation": explanation}), 200

    if not explanation:
        # Fallback templates if Groq API has latency
        if score <= 35:
            if language == 'hindi':
                explanation = f"**टाइपिंग विश्लेषण रिपोर्ट (सत्र {session_num}/8):**\n\n• **परिणाम:** {status_label} (स्कोर: {score}/100)\n• **ताल स्थिरता:** आपका औसत key hold time ({avg_hold:.0f}ms) और ताल परिवर्तनशीलता ({cv_hold:.2f}) पूरी तरह स्वस्थ बेसलाइन के अनुरूप है।\n• **प्रगति:** {trend.capitalize()} ताल दर्ज की गई है। 8 साप्ताहिक सत्र पूरे करके अपनी दीर्घकालिक मोटर स्थिरता बनाए रखें।"
            elif language == 'hinglish':
                explanation = f"**Typing Screening Report (Session {session_num}/8):**\n\n• **Status:** {status_label} (Score: {score}/100)\n• **Motor Timing:** Key hold time ({avg_hold:.0f}ms) and flight time ({avg_flight:.0f}ms) bilkul consistent hain.\n• **Progress:** Aapka rhythm {trend} hai. Weekly 8 sessions track karte rahein for long-term motor health monitoring."
            else:
                explanation = f"**Typing Screening Report (Session {session_num}/8):**\n\n• **Status:** {status_label} (Score: {score}/100)\n• **Biomarkers:** Key hold duration ({avg_hold:.0f}ms) and variability ({cv_hold:.2f}) are within healthy baseline parameters.\n• **Session Insight:** Rhythm stability is {trend}. Complete 8 weekly sessions to establish long-term clinical confidence."
        else:
            if language == 'hindi':
                explanation = f"**टाइपिंग विश्लेषण क्लिनिकल रिपोर्ट (सत्र {session_num}/8):**\n\n• **स्थिति:** {status_label} (स्कोर: {score}/100)\n• **बायोमार्कर संकेत:** की-प्रेस और रिलीज अंतराल में ताल विचलन (CV: {cv_hold:.2f}) दर्ज हुआ है।\n• **सलाह:** घबराएं नहीं, यह सामान्य थकान या प्रारंभिक मोटर बदलाव हो सकता है। सटीक परामर्श के लिए किसी न्यूरोलॉजिस्ट से यह रिपोर्ट साझा करें।"
            elif language == 'hinglish':
                explanation = f"**Typing Clinical Screening Report (Session {session_num}/8):**\n\n• **Status:** {status_label} (Score: {score}/100)\n• **Observations:** Key timing variability ({cv_hold:.2f}) elevated notice hui hai. Trend status: {trend}.\n• **Next Steps:** Screening metrics suggest rhythm variations. Share these parameters with a certified neurologist for formal clinical evaluation."
            else:
                explanation = f"**Typing Clinical Screening Report (Session {session_num}/8):**\n\n• **Status:** {status_label} (Score: {score}/100)\n• **Observations:** Sub-second motor fluctuations detected (CV: {cv_hold:.2f}, Hold: {avg_hold:.0f}ms).\n• **Next Steps:** We recommend sharing these screening trends with a neurologist for comprehensive motor evaluation."

    return jsonify({"explanation": explanation}), 200

# ── AI CHAT (GROQ) ──
# ── AI CHAT (GROQ + CLINICAL KNOWLEDGE ENGINE) ──
@app.route('/ai-chat', methods=['POST', 'OPTIONS'])
def ai_chat():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        data = request.get_json() or {}
        message = data.get('message', '').strip()
        history = data.get('history', [])
        test_context = data.get('test_context', None)

        test_info = ""
        if test_context:
            test_info = f"""
## Current User Context:
- Status: {test_context.get('status_label', 'Healthy')}
- Score: {test_context.get('risk_score', 'N/A')}/100
- Session: {test_context.get('session_num', 1)} of 8
- Trend: {test_context.get('trend', 'stable')}
- Key Hold Time: {test_context.get('avg_hold', 'N/A')}ms
- Flight Time (Key Gap): {test_context.get('avg_flight', 'N/A')}ms
"""

        system_prompt = f"""You are Charak AI — intelligent health companion for TypeSense, named after Maharishi Charaka, the ancient father of medicine.
{test_info}
## RULES:
1. Explain typing metrics (Hold time, Flight time in ms, Rhythm consistency, Spiral, Finger Tapping).
2. Flight time is the millisecond gap between releasing one key and pressing the next.
3. Hold time is how long a key remains pressed down.
4. Be supportive, empathetic, and scientifically responsible. Never give an absolute diagnosis; encourage medical consultation if asked.
5. If asked in Hindi/Hinglish, answer in friendly Hindi/Hinglish. If English, in English.
6. Keep answers informative, clear, and under 150 words."""

        messages = [{"role": "system", "content": system_prompt}]
        for h in history[-6:]:
            messages.append(h)
        messages.append({"role": "user", "content": message})

        reply = generate_groq_completion(messages, max_tokens=250)

        # ── SMART CLINICAL FALLBACK ENGINE (when LLM is offline) ──
        if not reply:
            msg_lower = message.lower()
            if any(w in msg_lower for w in ['flight time', 'flight', 'gap']):
                reply = "⏱️ **Flight Time (Key Gap)**: Yeh do keys ke beech ka millisecond interval hota hai — yaani ek key chhodne aur agli dabane ka samay. Healthy users mein yeh 120–180ms ke beech smooth aur consistent rehta hai. Sub-clinical motor delay ya hesitation mein flight time irregular ho jata hai."
            elif any(w in msg_lower for w in ['hold time', 'hold', 'press time']):
                reply = "⌨️ **Key Hold Time**: Yeh wo duration hai jitni der aap ek specific key ko daba ke rakhte hain (normal: 80–120ms). Bradykinesia (slowed muscle control) ya finger rigidity hone par hold time abnormally lamba (160ms+) ya erratic hone lagta hai."
            elif any(w in msg_lower for w in ['spiral', 'drawing', 'pencil']):
                reply = "🌀 **Archimedean Spiral Test**: Isme aapko screen par spiral trace karna hota hai. Clinical AI aapki drawing speed, radial deviation, aur micro-tremors ko track karta hai. Sub-clinical action tremors (4–6 Hz) drawing smoothness ko distort karte hain."
            elif any(w in msg_lower for w in ['tap', 'finger', 'mds', 'updrs', 'hand']):
                reply = "🖐️ **MDS-UPDRS Finger Tap Test**: Index finger aur thumb ke rapid tapping exercise se movement cadence, rhythm consistency, aur amplitude fatigue detect hoti hai. Yeh standard international neurological examination scale (UPDRS Part III) par based hai."
            elif any(w in msg_lower for w in ['parkinson', 'parkinsons', 'kya hai', 'symptom', 'lakshan', 'disease', 'bimaari']):
                reply = "🧠 **What is Parkinson's?**: Parkinson's ek progressive neurological condition hai jisme brain mein dopamine banane wale cells slowly deplete hote hain. 60–80% neurons khatam hone ke baad hi visible tremor aata hai. TypeSense micro-second motor patterns se isko saalon pehle screen karne mein help karta hai."
            elif any(w in msg_lower for w in ['doctor', 'neurologist', 'hospital', 'consult', 'ilaaj', 'treatment']):
                reply = "🏥 **Neurologist Consultation**: Agar aapka composite screening score elevated hai ya aap stiffness, resting tremor, ya balance issues experience kar rahe hain, to Movement Disorder Specialist / Neurologist se clinical evaluation karwayein. TypeSense ki 8-session PDF report unhe dikhana helpful rahega!"
            elif any(w in msg_lower for w in ['report', 'pdf', 'download', 'score']):
                reply = "📋 **Clinical PDF Report**: TypeSense aapke 8-week longitudinal data, keystroke metrics, spiral tremor charts, aur AI findings ko ek 3-page comprehensive clinical PDF report mein compile karta hai, jise aap apne doctor ke sath share kar sakte hain."
            elif any(w in msg_lower for w in ['hello', 'hi', 'namaste', 'hey', 'who are you', 'kon ho', 'kaise ho']):
                reply = "Namaste! 🪷 I am **Charak AI**, your neurological health assistant on TypeSense. I can explain your typing rhythm biomarkers (hold & flight time), Archimedean spiral test, finger tap cadence, or guide you on when to consult a neurologist. How can I help you today?"
            else:
                reply = f"Thank you for asking! Regarding **'{message}'**: TypeSense analyzes motor biomarkers like keystroke hold time, flight intervals, Archimedean spiral curvature, and finger tap cadence. For persistent motor concerns or diagnosis, please consult a qualified neurologist."


        return jsonify({"reply": reply})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"reply": "Namaste! I am Charak AI. TypeSense analyzes typing timing and motor biomarkers. How can I assist you today?"}), 200


# ── MULTI-MODAL ANALYSIS (SPIRAL + VOICE + HAND MOTION EXERCISE) ──
@app.route('/analyze/multimodal', methods=['POST', 'OPTIONS'])
def analyze_multimodal():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        data = request.get_json() or {}
        spiral = data.get('spiral') # { tremor_score: 0-100, speed_var: 0-1, deviation: 0-100 }
        voice = data.get('voice')   # { jitter_score: 0-100, shimmer_score: 0-100, stability: 0-100 }
        hand = data.get('hand')     # { tap_score: 0-100, amplitude_decay: 0-1, tap_count: int, cadence: float }
        typing = data.get('typing') # { risk_score: 0-100 }
        patient_name = data.get('patient_name', 'Patient')

        weights = []
        scores = []
        breakdown = {}

        if spiral and 'tremor_score' in spiral:
            s_score = float(spiral['tremor_score'])
            weights.append(0.35)
            scores.append(s_score)
            breakdown['spiral'] = {
                'score': round(s_score, 1),
                'label': 'Optimal Smoothness' if s_score < 35 else ('Mild Tremor' if s_score < 60 else 'Kinetic Tremor Detected'),
                'details': f"Tremor Index: {spiral.get('tremor_score', 0):.1f}%, Deviation: {spiral.get('deviation', 0):.1f}%"
            }

        if voice and 'stability' in voice:
            v_score = 100.0 - float(voice['stability']) # Invert stability to risk
            weights.append(0.30)
            scores.append(v_score)
            breakdown['voice'] = {
                'score': round(v_score, 1),
                'label': 'Normal Acoustic Tone' if v_score < 35 else ('Mild Dysphonia' if v_score < 60 else 'Vocal Instability'),
                'details': f"Stability: {voice.get('stability', 0):.1f}%, Jitter: {voice.get('jitter_score', 0):.1f}%"
            }

        if hand and 'tap_score' in hand:
            h_score = float(hand['tap_score'])
            weights.append(0.35)
            scores.append(h_score)
            breakdown['hand'] = {
                'score': round(h_score, 1),
                'label': 'Normal Rhythm & Amplitude' if h_score < 35 else ('Mild Fatigue Drop-off' if h_score < 60 else 'Bradykinesia Detected'),
                'details': f"Taps: {hand.get('tap_count', 0)}, Cadence: {hand.get('cadence', 0):.1f} Hz, Fatigue Decay: {hand.get('amplitude_decay', 0):.1f}%"
            }

        if typing and 'risk_score' in typing:
            t_score = float(typing['risk_score'])
            weights.append(0.20)
            scores.append(t_score)
            breakdown['typing'] = {
                'score': round(t_score, 1),
                'label': 'Healthy Rhythm' if t_score < 35 else ('Mild Inconsistency' if t_score < 60 else 'Sub-second Delay'),
                'details': f"Typing Risk Score: {t_score:.1f}%"
            }

        if not scores:
            return jsonify({"error": "No valid biomarker tests provided"}), 400

        total_weight = sum(weights)
        composite_score = sum(s * w for s, w in zip(scores, weights)) / total_weight
        composite_score = round(max(0.0, min(100.0, composite_score)), 1)

        if composite_score < 35.0:
            verdict = "HEALTHY MOTOR BASELINE"
            verdict_desc = "All multi-modal biomarkers (spiral, voice phonation, hand tapping) demonstrate healthy motor coordination, consistent velocity, and optimal dopamine-regulated timing."
            verdict_class = "healthy"
        elif composite_score < 60.0:
            verdict = "MILD / INCONSISTENT VARIABILITY"
            verdict_desc = "Minor fluctuations in motor rhythm or vocal stability observed. Could be attributable to temporary fatigue, stress, or early sub-clinical motor variance."
            verdict_class = "inconsistent"
        else:
            verdict = "ELEVATED NEUROLOGICAL RISK"
            verdict_desc = "Noticeable kinetic tremors, acoustic frequency instability, or bradykinesia amplitude decay detected across multiple modalities. Clinical specialist consultation is recommended."
            verdict_class = "elevated"

        return jsonify({
            "composite_score": composite_score,
            "verdict": verdict,
            "verdict_desc": verdict_desc,
            "verdict_class": verdict_class,
            "breakdown": breakdown,
            "tests_completed": len(scores)
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/ai-explain-multimodal', methods=['POST', 'OPTIONS'])
def ai_explain_multimodal():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        data = request.get_json() or {}
        patient_name = data.get('patient_name', 'Patient')
        language = data.get('language', 'english').lower()
        composite_score = data.get('composite_score', 25)
        verdict = data.get('verdict', 'HEALTHY MOTOR BASELINE')
        breakdown = data.get('breakdown', {})

        spiral_info = breakdown.get('spiral', {}).get('details', 'N/A')
        voice_info = breakdown.get('voice', {}).get('details', 'N/A')
        hand_info = breakdown.get('hand', {}).get('details', 'N/A')
        typing_info = breakdown.get('typing', {}).get('details', 'N/A')

        prompt = f"""You are Charak AI, an advanced clinical neurology screening intelligence specializing in multi-modal movement disorder evaluation.
Generate a comprehensive, structured clinical neurology report for patient {patient_name} based on the following multi-modal screening results:

- Overall Composite Neurological Risk Score: {composite_score}/100
- Multi-Modal Clinical Classification: {verdict}
- 1. Keystroke Rhythm Dynamics: {typing_info}
- 2. Archimedean Spiral Drawing Test (Kinetic Tremor & Micrographia): {spiral_info}
- 3. MDS-UPDRS Task 3.4 Live Finger Tapping (Bradykinesia & Amplitude Decay): {hand_info}
- 4. Voice Acoustic Phonation (Acoustic Dysphonia, Pitch Jitter & Shimmer): {voice_info}

Language requirement: {language} (if 'hindi', formal Hindi script; if 'hinglish', friendly conversational Hinglish; if 'english', clear clinical English).

Structure the clinical summary strictly into the following 4 sections:
1. **🔬 What This Test Screens & How It Works**: Explain in simple terms that TypeSense captures sub-second motor rhythms, fine finger coordination, and motor timing, which are governed by dopamine circuits in the basal ganglia.
2. **📊 Overall Triangulated Score & Clinical Baseline**: Detail the composite score of {composite_score}/100 and explain what the '{verdict}' classification indicates.
3. **🧬 Modality-by-Modality Deep Dive**:
   - **Typing Rhythm Dynamics**: Hold duration (ms), flight latency gap (ms), and motor rhythm consistency.
   - **Archimedean Spiral Drawing**: Kinetic tremor index, drawing velocity (px/s), and line smoothness.
   - **MDS-UPDRS Finger Tapping**: Bradykinesia score, tapping cadence (Hz), and fatigue decay.
   - **Voice Acoustic Phonation** (if present): Sustained vocal cord stability and pitch jitter.
4. **🩺 Longitudinal Health Plan & Neurologist Guidance**: Actionable advice for {patient_name}, tracking progress across 8 sessions, and key points to discuss with a neurologist."""

        explanation = generate_groq_completion([{"role": "user", "content": prompt}], max_tokens=700)

        if not explanation:
            if language == 'hindi':
                explanation = f"""**1. 🔬 यह परीक्षण क्या है और कैसे काम करता है:**
TypeSense आपके सब-सेकंड मोटर रिदम, उंगलियों के सूक्ष्म समन्वय और गति का मूल्यांकन करता है, जो मस्तिष्क के डोपामाइन मोटर पाथवे द्वारा नियंत्रित होते हैं।

**2. 📊 समग्र स्कोर और नैदानिक स्थिति:**
• **समग्र मोटर जोखिम स्कोर:** {composite_score}/100
• **नैदानिक स्थिति:** {verdict}

**3. 🧬 प्रत्येक व्यायाम का विस्तृत विश्लेषण:**
• **कीस्ट्रोक रिदम (Typing):** {typing_info} — की होल्ड टाइम और फ्लाइट गैप का विश्लेषण।
• **स्पाइरल ड्रॉइंग (Spiral Drawing):** {spiral_info} — काइनेटिक ट्रेमर और ड्राइंग स्थिरता।
• **फिंगर टैपिंग (MDS-UPDRS 3.4):** {hand_info} — ब्रेडीकाइनेसिया और 10-सेकंड गति निरंतरता।
• **वॉयस एनालिसिस (Voice):** {voice_info} — वोकल कॉर्ड स्थिरता और ध्वनिक जिटर।

**4. 🩺 नैदानिक मार्गदर्शन एवं डॉक्टर परामर्श:**
यह एक प्रारंभिक स्क्रीनिंग टूल है। यदि आवश्यक हो तो विस्तृत न्यूरोलॉजिकल मूल्यांकन के लिए अपने नजदीकी न्यूरोलॉजिस्ट से परामर्श लें और 8-सप्ताह के अनुदैर्ध्य ट्रैकिंग को जारी रखें।"""
            elif language == 'hinglish':
                explanation = f"""**1. 🔬 What This Test Screens & How It Works:**
TypeSense aapke sub-second motor movements, finger hold duration, aur rhythmic coordination ko screen karta hai jo basal ganglia ke dopamine motor circuits se control hoti hain.

**2. 📊 Overall Score & Clinical Baseline:**
• **Composite Motor Risk Score:** {composite_score}/100
• **Clinical Classification:** {verdict}

**3. 🧬 Modality-by-Modality Deep Dive:**
• **Keystroke Rhythm Dynamics:** {typing_info} — Hold time & flight gap analysis.
• **Spiral Drawing Tremor:** {spiral_info} — Kinetic tremor and drawing smoothness.
• **MDS-UPDRS Finger Tapping:** {hand_info} — Bradykinesia cadence and amplitude fatigue decay.
• **Voice Acoustic Phonation:** {voice_info} — Vocal cord vibration stability.

**4. 🩺 Longitudinal Guidance & Specialist Advice:**
Continue weekly re-tests across the 8-session program. Share this detailed objective report with a verified neurologist for clinical confirmation."""
            else:
                explanation = f"""**1. 🔬 What This Screening Test Evaluates:**
TypeSense monitors sub-second motor timing, fine motor kinematics, and rhythmic coordination. These subtle sub-conscious reflexes are regulated by dopamine motor pathways in the brain's basal ganglia.

**2. 📊 Overall Triangulated Score & Clinical Baseline:**
• **Composite Neurological Risk Score:** {composite_score}/100
• **Clinical Classification:** {verdict}

**3. 🧬 Modality-by-Modality Clinical Analysis:**
• **Keystroke Dynamics (Typing):** {typing_info} — Analyzes key hold duration and transition flight gaps.
• **Archimedean Spiral Tracing:** {spiral_info} — Evaluates kinetic tremor and smooth drawing trajectory.
• **MDS-UPDRS Live Finger Tapping:** {hand_info} — Measures bradykinesia index, cadence, and fatigue decay over 10 seconds.
• **Voice Acoustic Phonation:** {voice_info} — Quantifies sustained acoustic stability and pitch jitter.

**4. 🩺 Clinical Next Steps & Neurologist Follow-Up:**
Objective multi-modal digital biomarkers provide valuable trend data. Maintain your weekly 8-session monitoring schedule and share these quantified metrics with your consulting neurologist."""

        return jsonify({"explanation": explanation}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

# ── YOGA REHABILITATION PROGRESS PERSISTENCE ──
YOGA_STORE_FILE = os.path.join(os.path.dirname(__file__), 'yoga_progress.json')

def load_yoga_store():
    if os.path.exists(YOGA_STORE_FILE):
        try:
            with open(YOGA_STORE_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            return {}
    return {}

def save_yoga_store(data):
    try:
        with open(YOGA_STORE_FILE, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2)
    except Exception:
        pass

@app.route('/yoga/save-session', methods=['POST', 'OPTIONS'])
def save_yoga_session():
    if request.method == 'OPTIONS':
        return '', 204
    try:
        data = request.get_json() or {}
        user_id = data.get('user_id', 'anonymous')
        day_number = data.get('day_number', 1)
        accuracy = data.get('accuracy', 90)
        streak = data.get('streak', 1)

        store = load_yoga_store()
        user_data = store.get(user_id, {
            'completed_days': [],
            'streak': 1,
            'sessions': []
        })

        if day_number not in user_data['completed_days']:
            user_data['completed_days'].append(day_number)
        user_data['streak'] = streak
        user_data['sessions'].append({
            'day': day_number,
            'accuracy': accuracy,
            'timestamp': datetime.datetime.utcnow().isoformat()
        })

        store[user_id] = user_data
        save_yoga_store(store)

        return jsonify({'status': 'saved', 'completed_days': user_data['completed_days'], 'streak': streak}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@app.route('/yoga/progress/<user_id>', methods=['GET'])
def get_yoga_progress(user_id):
    try:
        store = load_yoga_store()
        user_data = store.get(user_id, {
            'completed_days': [],
            'streak': 1,
            'sessions': []
        })
        return jsonify(user_data), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ── FRONTEND STATIC SERVING ──
@app.route('/', methods=['GET'])
def root():
    return send_from_directory(FRONTEND_DIR, 'index.html')

@app.route('/typing.html', methods=['GET'])
def typing_page():
    return send_from_directory(FRONTEND_DIR, 'typing.html')

@app.route('/index.html', methods=['GET'])
def index_page():
    return send_from_directory(FRONTEND_DIR, 'index.html')

@app.route('/motion.html', methods=['GET'])
def motion_page():
    return send_from_directory(FRONTEND_DIR, 'motion.html')

@app.route('/yoga.html', methods=['GET'])
def yoga_page():
    return send_from_directory(FRONTEND_DIR, 'yoga.html')

@app.route('/frontend/<path:filename>', methods=['GET'])
def serve_frontend_alias(filename):
    return send_from_directory(FRONTEND_DIR, filename)

@app.route('/<path:filename>', methods=['GET'])
def serve_root_file(filename):
    file_path = os.path.join(FRONTEND_DIR, filename)
    if os.path.exists(file_path):
        return send_from_directory(FRONTEND_DIR, filename)
    return jsonify({"error": f"File '{filename}' not found"}), 404

@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "status": "running",
        "engine": "Pure Python Random Forest",
        "groq_ai": groq_client is not None,
        "total_sessions": get_session_count()
    })

if __name__ == '__main__':
    port = int(os.environ.get("PORT", 5000))
    print(f"Server starting on http://0.0.0.0:{port}", flush=True)
    app.run(host="0.0.0.0", port=port)