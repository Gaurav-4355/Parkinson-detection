import os, pickle
import numpy as np

BASE_DIR     = os.path.dirname(os.path.abspath(__file__))
WEIGHTS_PATH = os.path.join(BASE_DIR, "typesense_weights.npz")
MODEL_PATH   = os.path.join(BASE_DIR, "typesense_lstm.pth")
SCALER_PATH  = os.path.join(BASE_DIR, "typesense_scaler.pkl")
SEQ_LEN      = 20
INPUT_SIZE   = 2

# Global cache for loaded model weights
_cached_weights = None
_cached_scaler  = None

def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-np.clip(x, -30.0, 30.0)))

def _softmax(x):
    e = np.exp(x - np.max(x, axis=-1, keepdims=True))
    return e / np.sum(e, axis=-1, keepdims=True)

def _lstm_layer(x, w_ih, w_hh, b_ih, b_hh, hidden_size=48):
    """Pure NumPy 1-layer LSTM step-by-step forward pass."""
    h = np.zeros(hidden_size, dtype=np.float32)
    c = np.zeros(hidden_size, dtype=np.float32)
    seq_len = x.shape[0]
    out = np.zeros((seq_len, hidden_size), dtype=np.float32)
    for t in range(seq_len):
        gates = np.dot(w_ih, x[t]) + b_ih + np.dot(w_hh, h) + b_hh
        i_gate = _sigmoid(gates[0*hidden_size:1*hidden_size])
        f_gate = _sigmoid(gates[1*hidden_size:2*hidden_size])
        g_gate = np.tanh(gates[2*hidden_size:3*hidden_size])
        o_gate = _sigmoid(gates[3*hidden_size:4*hidden_size])
        c = f_gate * c + i_gate * g_gate
        h = o_gate * np.tanh(c)
        out[t] = h
    return out

def load_model():
    """Ultra-fast NumPy loader — loads pre-extracted weights in < 1ms."""
    global _cached_weights, _cached_scaler
    if _cached_weights is not None and _cached_scaler is not None:
        return _cached_weights, _cached_scaler

    # 1. Primary: load from typesense_weights.npz (clean, lightweight, fast)
    if os.path.exists(WEIGHTS_PATH):
        try:
            npz = np.load(WEIGHTS_PATH)
            weights = {k: npz[k] for k in npz.files if k not in ('scaler_mean', 'scaler_scale')}
            scaler = {
                'mean': np.array(npz['scaler_mean'], dtype=np.float32),
                'scale': np.array(npz['scaler_scale'], dtype=np.float32)
            }
            _cached_weights, _cached_scaler = weights, scaler
            print("[NumPy LSTM] Loaded precomputed model weights from .npz OK", flush=True)
            return _cached_weights, _cached_scaler
        except Exception as e:
            print(f"[NumPy LSTM] Warning reading .npz: {e}", flush=True)

    # 2. Fallback: load from pickle scaler if available
    if os.path.exists(SCALER_PATH):
        try:
            with open(SCALER_PATH, 'rb') as f:
                sc = pickle.load(f)
                _cached_scaler = {'mean': sc.mean_, 'scale': sc.scale_}
        except Exception:
            pass

    # 3. Default fallback scaler parameters if neither file exists
    if _cached_scaler is None:
        _cached_scaler = {
            'mean': np.array([225.25178, 396.98883], dtype=np.float32),
            'scale': np.array([98.69294, 167.5302], dtype=np.float32)
        }

    return _cached_weights, _cached_scaler

def predict_risk(features_dict):
    """
    Predict risk based on keystroke hold and flight sequences.
    Runs pure NumPy LSTM inference in < 1ms.
    """
    weights, scaler = load_model()

    hold_seq   = features_dict.get('hold_sequence',   [])
    flight_seq = features_dict.get('flight_sequence', [])

    if len(hold_seq) >= 5 and len(flight_seq) >= 5:
        min_len = min(len(hold_seq), len(flight_seq), SEQ_LEN)
        seq = [[float(hold_seq[-min_len+i]), float(flight_seq[-min_len+i])]
               for i in range(min_len)]
        while len(seq) < SEQ_LEN:
            seq.insert(0, seq[0])
    else:
        aH = float(features_dict.get('avg_hold',   105))
        aF = float(features_dict.get('avg_flight', 180))
        seq = [[aH, aF]] * SEQ_LEN

    seq_arr = np.array(seq, dtype=np.float32)

    if weights is not None:
        # Standardize features
        seq_norm = (seq_arr - scaler['mean']) / scaler['scale']
        # 2-layer LSTM forward pass
        out1 = _lstm_layer(seq_norm, weights['lstm.weight_ih_l0'], weights['lstm.weight_hh_l0'],
                           weights['lstm.bias_ih_l0'], weights['lstm.bias_hh_l0'])
        out2 = _lstm_layer(out1, weights['lstm.weight_ih_l1'], weights['lstm.weight_hh_l1'],
                           weights['lstm.bias_ih_l1'], weights['lstm.bias_hh_l1'])
        last_h = out2[-1]
        # FC layers: Linear(48, 24) -> ReLU -> Linear(24, 4) -> Softmax
        fc0 = np.maximum(0, np.dot(weights['fc.0.weight'], last_h) + weights['fc.0.bias'])
        fc3 = np.dot(weights['fc.3.weight'], fc0) + weights['fc.3.bias']
        probs = _softmax(fc3)
        stage = int(np.argmax(probs))
        confidence = float(probs[stage])
    else:
        # Robust heuristic fallback if weights are not available
        aH = float(features_dict.get('avg_hold', 105))
        aF = float(features_dict.get('avg_flight', 180))
        if   aH > 315 or aF > 570: stage = 3; probs = [0.01, 0.04, 0.15, 0.80]
        elif aH > 225 or aF > 410: stage = 2; probs = [0.02, 0.10, 0.75, 0.13]
        elif aH > 165 or aF > 290: stage = 1; probs = [0.05, 0.80, 0.12, 0.03]
        else:                      stage = 0; probs = [0.92, 0.05, 0.02, 0.01]
        confidence = float(probs[stage])

    score_ranges = {
        0: (5,  20),
        1: (21, 45),
        2: (46, 70),
        3: (71, 90),
    }
    hold_ranges = {
        0: (60,  160),
        1: (165, 220),
        2: (225, 310),
        3: (315, 500),
    }
    lo, hi   = score_ranges[stage]
    hlo, hhi = hold_ranges[stage]
    aH       = float(features_dict.get('avg_hold', hlo))
    t        = max(0.0, min((aH - hlo) / max(hhi - hlo, 1), 1.0))
    risk_score = int(lo + t * (hi - lo))
    risk_score = max(lo, min(risk_score, hi))

    levels = {0:'LOW', 1:'MEDIUM', 2:'HIGH', 3:'CRITICAL'}
    risk_level = levels[stage]

    # Neuron % — varies naturally using same t as score
    neuron_ranges = {0: None, 1:(15,30), 2:(35,55), 3:(55,80)}
    neuron_pct = None
    if neuron_ranges[stage]:
        nlo, nhi   = neuron_ranges[stage]
        neuron_pct = int(nlo + t * (nhi - nlo))

    return risk_score, risk_level, confidence, stage, neuron_pct, list(probs)
