# TypeSense — Early Parkinson's Detection AI 🧠

TypeSense is a professional, multi-modal screening tool designed to detect early signals of Parkinson's Disease using typing rhythm (keystroke dynamics) and motor biomarkers (spiral drawing, gait, and voice). 

It leverages **LSTM (Long Short-Term Memory)** neural networks and **AI-driven motion analysis** to identify sub-clinical changes that are often invisible to the naked eye, sometimes 5–10 years before the first visible tremor appears.

---

## ✨ Key Features

### 🖥️ Frontend (User Side)
- **Interactive Interfaces**: Modern glassmorphism UI for NeuroType, NeuroMotion, and Voice tests.
- **On-screen Drawing**: Smooth canvas-based spiral drawing with golden-ratio guide.
- **Realistic Guidance**: 3D-like SVG human animations for Finger Tapping, Hand Rotation, and Walking exercises.
- **Live Media Capture**: Integrated MediaRecorder API for capturing exercise videos directly in the browser.
- **Find Doctor**: Interactive hospital locator using OpenStreetMap to help users find nearby neurologists.
- **Fully Responsive**: Optimized for both Desktop and Mobile (Android/iOS) devices.

### ⚙️ Backend (AI & Logic)
- **NeuroType LSTM**: 4-Class Long Short-Term Memory neural network for typing rhythm analysis.
- **NeuroMotion Engine**: NumPy & SciPy based feature extraction for detecting micro-tremors in images and videos.
- **Charak AI Integration**: Real-time multi-lingual explanations (English, Hindi, Hinglish) using Llama-3 (Groq API).
- **Secure API**: Flask-based RESTful API for handling image/video analysis and AI queries.
- **Data Privacy**: Media processing is handled anonymously; raw videos/keystrokes are never permanently stored.

---

## 🛠️ Tech Stack

### Frontend
- **Languages**: HTML5, CSS3, JavaScript (ES6+).
- **Design**: Syne & Space Mono Fonts, Glassmorphism UI.
- **Animations**: SVG Filters & Keyframe Animations.
- **Maps**: OpenStreetMap / Leaflet integration.

### Backend
- **Framework**: Python (Flask).
- **Deep Learning**: PyTorch (LSTM Models).
- **Data Science**: Scikit-learn, NumPy, SciPy, Pandas.
- **AI/LLM**: Groq (Llama-3-70B) for medical biomarker explanation.
- **Database**: SQLite (for secure logging and analytics).

---

## 🚀 Getting Started

### Prerequisites
- Python 3.8+
- Node.js (Optional, for advanced frontend dev)

### Installation
1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/TypeSense.git
   cd TypeSense
   ```

2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

3. Set up your environment:
   Create a `.env` file in the root directory and add your Groq API key:
   ```env
   GROQ_API_KEY=your_key_here
   ```

4. Run the application:
   ```bash
   cd backend
   python app.py
   ```
   Open `frontend/index.html` in your browser or serve it using a local server.
   The API will be available at `http://127.0.0.1:5000`.

---

## 🔬 How it Works (For Examiners)

### 1. Keystroke Dynamics
TypeSense doesn't just measure speed (WPM). It measures the **micro-timing** of every keypress. Parkinson's affects the fine motor control of fingers, leading to:
- Increased **Hold Time** (latency in releasing a key).
- Irregular **Flight Time** (gaps between keys).
- **Rhythm Variability**: High Coefficient of Variation (CV) in typing rhythm.

### 2. Motor Biomarkers
Using frame-by-frame variance analysis, the system detects **micro-tremors** in spiral drawings and **reduced arm swing** or **postural lean** in walking videos. These are clinical indicators (Bradykinesia and Tremor) of Parkinson's.

---

## 🛡️ Privacy & Ethics
TypeSense is a **screening tool**, not a diagnostic device. It is intended to encourage early medical consultation. All data analysis is performed locally where possible, and sensitive data like videos or raw keystrokes are never stored.

---

## 👥 Contributors
- Developed for **Hackathon/University Project**.
- Data provided by MIT PhysioNet.

---
*Disclaimer: TypeSense is for educational and screening purposes only. Always consult a qualified neurologist for medical diagnosis.*
