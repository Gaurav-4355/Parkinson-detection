import os, csv, math, random, pickle
import numpy as np

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CSV_PATH = os.path.join(BASE_DIR, "neuroqwerty_processed.csv")
MODEL_CACHE_PATH = os.path.join(BASE_DIR, "typesense_rf.pkl")

# Global in-memory cache for trained model
_trained_rf = None

# ─── Feature Engineering ─────────────────────────────────────────
def extract_feature_vector(row):
    """
    Extract 10 features: 6 original + 4 speed-normalized engineered features.
    This ensures fast typing alone does not skew the model into false negatives.
    """
    avg_hold = float(row.get('avg_hold', 105))
    avg_flight = float(row.get('avg_flight', 180))
    std_hold = float(row.get('std_hold', 40))
    cv_hold = float(row.get('cv_hold', 0.35))
    cv_flight = float(row.get('cv_flight', 0.50))
    lr_asym = float(row.get('lr_asymmetry', 15))

    # Speed-normalized engineered features
    flight_hold_ratio = avg_flight / max(avg_hold, 1.0)
    norm_asymmetry = lr_asym / max(avg_hold, 1.0)
    rhythm_inconsistency = cv_hold * cv_flight
    cv_diff = abs(cv_hold - cv_flight)

    return [
        avg_hold,
        avg_flight,
        std_hold,
        cv_hold,
        cv_flight,
        lr_asym,
        flight_hold_ratio,
        norm_asymmetry,
        rhythm_inconsistency,
        cv_diff
    ]

# ─── Pure Python Random Forest Implementation ───────────────────
class DecisionTreeNode:
    def __init__(self, feature_idx=None, threshold=None, left=None, right=None, value=None):
        self.feature_idx = feature_idx
        self.threshold = threshold
        self.left = left
        self.right = right
        self.value = value  # Probability of class 1 if leaf

    @property
    def is_leaf(self):
        return self.value is not None

class DecisionTreeClassifier:
    def __init__(self, max_depth=4, min_samples_split=3):
        self.max_depth = max_depth
        self.min_samples_split = min_samples_split
        self.root = None

    def _gini(self, y_left, y_right):
        n = len(y_left) + len(y_right)
        if n == 0:
            return 0.0
        g_left = 1.0 - sum((y_left.count(c) / max(len(y_left), 1)) ** 2 for c in [0, 1])
        g_right = 1.0 - sum((y_right.count(c) / max(len(y_right), 1)) ** 2 for c in [0, 1])
        return (len(y_left) / n) * g_left + (len(y_right) / n) * g_right

    def _best_split(self, X, y, feature_indices):
        best_score = float('inf')
        best_feat, best_thresh = None, None

        for feat_idx in feature_indices:
            values = sorted(set(row[feat_idx] for row in X))
            if len(values) <= 1:
                continue
            # Sample thresholds between adjacent values
            thresholds = [(values[i] + values[i+1]) / 2.0 for i in range(len(values)-1)]
            if len(thresholds) > 15:
                # Subsample if too many
                step = len(thresholds) // 15
                thresholds = thresholds[::step]

            for thresh in thresholds:
                y_left = [y[i] for i in range(len(X)) if X[i][feat_idx] <= thresh]
                y_right = [y[i] for i in range(len(X)) if X[i][feat_idx] > thresh]

                if not y_left or not y_right:
                    continue

                score = self._gini(y_left, y_right)
                if score < best_score:
                    best_score = score
                    best_feat = feat_idx
                    best_thresh = thresh

        return best_feat, best_thresh

    def _build_tree(self, X, y, depth=0):
        n_samples = len(X)
        n_features = len(X[0])

        # Base conditions for leaf
        if depth >= self.max_depth or n_samples < self.min_samples_split or len(set(y)) == 1:
            prob = sum(y) / max(n_samples, 1)
            return DecisionTreeNode(value=prob)

        # Random subset of features (sqrt heuristic)
        m_features = max(2, int(math.sqrt(n_features)))
        feature_indices = random.sample(range(n_features), m_features)

        feat_idx, thresh = self._best_split(X, y, feature_indices)
        if feat_idx is None:
            prob = sum(y) / max(n_samples, 1)
            return DecisionTreeNode(value=prob)

        left_idx = [i for i in range(n_samples) if X[i][feat_idx] <= thresh]
        right_idx = [i for i in range(n_samples) if X[i][feat_idx] > thresh]

        if not left_idx or not right_idx:
            prob = sum(y) / max(n_samples, 1)
            return DecisionTreeNode(value=prob)

        left_node = self._build_tree([X[i] for i in left_idx], [y[i] for i in left_idx], depth + 1)
        right_node = self._build_tree([X[i] for i in right_idx], [y[i] for i in right_idx], depth + 1)

        return DecisionTreeNode(feature_idx=feat_idx, threshold=thresh, left=left_node, right=right_node)

    def fit(self, X, y):
        self.root = self._build_tree(X, y)

    def _predict_prob_one(self, node, x):
        if node.is_leaf:
            return node.value
        if x[node.feature_idx] <= node.threshold:
            return self._predict_prob_one(node.left, x)
        else:
            return self._predict_prob_one(node.right, x)

    def predict_proba(self, X):
        return [self._predict_prob_one(self.root, x) for x in X]

class PureRandomForest:
    def __init__(self, n_estimators=60, max_depth=4, seed=42):
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.seed = seed
        self.trees = []
        self.means = []
        self.stds = []

    def fit(self, X, y):
        random.seed(self.seed)
        n_samples = len(X)
        n_features = len(X[0])

        # Compute z-score scaling
        self.means = [float(np.mean([row[i] for row in X])) for i in range(n_features)]
        self.stds = [float(np.std([row[i] for row in X]) + 1e-6) for i in range(n_features)]

        # Normalize training data
        X_norm = [[(row[i] - self.means[i]) / self.stds[i] for i in range(n_features)] for row in X]

        self.trees = []
        for _ in range(self.n_estimators):
            # Bootstrap sample
            boot_idx = [random.randint(0, n_samples - 1) for _ in range(n_samples)]
            X_boot = [X_norm[i] for i in boot_idx]
            y_boot = [y[i] for i in boot_idx]

            tree = DecisionTreeClassifier(max_depth=self.max_depth)
            tree.fit(X_boot, y_boot)
            self.trees.append(tree)

    def predict_proba_single(self, raw_feat_vector):
        # Normalize
        norm_feat = [(raw_feat_vector[i] - self.means[i]) / self.stds[i] for i in range(len(raw_feat_vector))]
        tree_probs = [tree.predict_proba([norm_feat])[0] for tree in self.trees]
        return float(np.mean(tree_probs))

# ─── Model Training & Loader ─────────────────────────────────────
def train_and_cache_rf():
    global _trained_rf
    if not os.path.exists(CSV_PATH):
        print(f"[Model] Warning: {CSV_PATH} not found, using fallback classifier.", flush=True)
        return None

    rows = []
    with open(CSV_PATH, 'r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        for row in reader:
            rows.append(row)

    X = [extract_feature_vector(r) for r in rows]
    y = [int(float(r['label'])) for r in rows]

    rf = PureRandomForest(n_estimators=70, max_depth=4, seed=101)
    rf.fit(X, y)
    _trained_rf = rf

    # Cache to disk for instant subsequent loads
    try:
        with open(MODEL_CACHE_PATH, 'wb') as f:
            pickle.dump(rf, f)
        print(f"[Model] Random Forest trained & cached successfully ({len(rows)} samples)", flush=True)
    except Exception as e:
        print(f"[Model] Cache write notice: {e}", flush=True)

    return _trained_rf

def load_model():
    """Load Random Forest classifier from memory or disk cache."""
    global _trained_rf
    if _trained_rf is not None:
        return _trained_rf

    if os.path.exists(MODEL_CACHE_PATH):
        try:
            with open(MODEL_CACHE_PATH, 'rb') as f:
                _trained_rf = pickle.load(f)
            print("[Model] Random Forest loaded from cache OK", flush=True)
            return _trained_rf
        except Exception as e:
            print(f"[Model] Cache load notice: {e}", flush=True)

    return train_and_cache_rf()

# ─── Risk Prediction & Longitudinal Analysis ─────────────────────
def predict_risk(features_dict, past_sessions=None):
    """
    Predicts Parkinson's risk score using Random Forest + speed-normalized features.
    If past_sessions are provided, factors in longitudinal stability/progression.
    """
    rf = load_model()
    feat_vec = extract_feature_vector(features_dict)

    if rf is not None:
        raw_prob = rf.predict_proba_single(feat_vec)
    else:
        # Fallback heuristic
        h = float(features_dict.get('avg_hold', 105))
        cv_h = float(features_dict.get('cv_hold', 0.35))
        raw_prob = 0.35 * min(1.0, h / 200.0) + 0.65 * min(1.0, cv_h / 0.7)

    # Scale raw probability into risk score (0-100)
    risk_score = int(round(raw_prob * 100))
    risk_score = max(5, min(95, risk_score))

    # Determine honest screening status
    if risk_score <= 35:
        risk_level = "LOW"
        status_label = "Healthy Rhythm Baseline"
        stage_title = "✅ Normal Motor Rhythm"
        stage_desc = "Your keystroke timing and rhythm variability are within the healthy baseline."
    elif risk_score <= 60:
        risk_level = "MEDIUM"
        status_label = "Mild Rhythm Inconsistency"
        stage_title = "⚠️ Minor Rhythm Variation"
        stage_desc = "Minor fluctuations in keystroke consistency detected. Could be normal fatigue or early motor variation."
    else:
        risk_level = "HIGH"
        status_label = "Elevated Rhythm Deviation"
        stage_title = "🔶 Elevated Rhythm Variations Detected"
        stage_desc = "Noticeable motor timing and release variations detected. We recommend sharing this report with a neurologist."

    confidence = round(0.78 + 0.14 * (len(past_sessions or []) / 7.0), 2)
    confidence = min(0.92, confidence)

    # Longitudinal trend analysis
    trend = "stable"
    trend_insight = "Single session baseline recorded."
    if past_sessions and len(past_sessions) > 0:
        past_scores = [s.get('risk_score', risk_score) for s in past_sessions]
        past_cvs = [s.get('cv_hold', float(features_dict.get('cv_hold', 0.35))) for s in past_sessions]

        avg_past_score = sum(past_scores) / len(past_scores)
        score_diff = risk_score - avg_past_score

        if score_diff > 12:
            trend = "worsening"
            trend_insight = "Rhythm variability shows slight elevation compared to your baseline sessions."
        elif score_diff < -8:
            trend = "improving"
            trend_insight = "Your keystroke timing consistency improved compared to previous sessions! 👍"
        else:
            trend = "stable"
            trend_insight = "Your typing rhythm consistency remains stable and consistent across sessions 👍"

    return {
        "risk_score": risk_score,
        "risk_level": risk_level,
        "status_label": status_label,
        "stage_title": stage_title,
        "stage_desc": stage_desc,
        "confidence": confidence,
        "raw_prob": round(raw_prob, 3),
        "trend": trend,
        "trend_insight": trend_insight
    }
