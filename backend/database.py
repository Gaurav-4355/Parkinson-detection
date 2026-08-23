import sqlite3, os, json, uuid
from datetime import datetime, timedelta

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "typesense.db")

def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def create_tables():
    conn = get_connection()
    cur = conn.cursor()

    # Users table
    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id            TEXT PRIMARY KEY,
            email         TEXT,
            name          TEXT,
            age_group     TEXT,
            typing_exp    TEXT,
            profession    TEXT DEFAULT 'General',
            auth_provider TEXT DEFAULT 'guest',
            created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # Sessions table linked to user
    cur.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id          TEXT,
            session_id       TEXT NOT NULL,
            session_num      INTEGER DEFAULT 1,
            avg_hold         REAL,
            std_hold         REAL,
            avg_flight       REAL,
            std_flight       REAL,
            cv_hold          REAL,
            cv_flight        REAL,
            lr_asymmetry     REAL,
            keystroke_count  INTEGER,
            risk_score       INTEGER,
            risk_level       TEXT,
            status_label     TEXT,
            created_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id)
        )
    """)

    # Check and migrate legacy columns if needed
    cur.execute("PRAGMA table_info(users)")
    user_columns = [col['name'] for col in cur.fetchall()]
    if 'profession' not in user_columns:
        cur.execute("ALTER TABLE users ADD COLUMN profession TEXT DEFAULT 'General'")

    cur.execute("PRAGMA table_info(sessions)")
    columns = [col['name'] for col in cur.fetchall()]
    if 'user_id' not in columns:
        cur.execute("ALTER TABLE sessions ADD COLUMN user_id TEXT DEFAULT 'guest'")
    if 'session_num' not in columns:
        cur.execute("ALTER TABLE sessions ADD COLUMN session_num INTEGER DEFAULT 1")
    if 'status_label' not in columns:
        cur.execute("ALTER TABLE sessions ADD COLUMN status_label TEXT DEFAULT 'Healthy Rhythm Baseline'")
    if 'composite_score' not in columns:
        cur.execute("ALTER TABLE sessions ADD COLUMN composite_score INTEGER")

    conn.commit()
    conn.close()
    print("[DB] Tables initialized & migrated OK (users & sessions).", flush=True)

def get_or_create_user(email=None, name=None, age_group="18-35", typing_exp="5+ years", auth_provider="guest", user_id=None, profession="General"):
    conn = get_connection()
    cur = conn.cursor()

    # Clean name if provided
    clean_name = name.strip() if (name and isinstance(name, str) and name.strip()) else None

    # Derive fallback name from email if no name given
    fallback_name = None
    if email and '@' in email:
        username_part = email.split('@')[0].replace('.', ' ').replace('_', ' ')
        fallback_name = ' '.join(word.capitalize() for word in username_part.split())

    if user_id:
        cur.execute("SELECT * FROM users WHERE id = ?", (user_id,))
        row = cur.fetchone()
        if row:
            existing = dict(row)
            # If a clean name is provided, update it; otherwise keep existing if it's not generic 'User ...'
            if clean_name:
                updated_name = clean_name
            elif existing.get('name', '').startswith('User ') or existing.get('name', '') == fallback_name:
                updated_name = clean_name or existing.get('name') or fallback_name
            else:
                updated_name = existing.get('name')

            cur.execute("""
                UPDATE users 
                SET name = COALESCE(?, name),
                    age_group = COALESCE(?, age_group),
                    typing_exp = COALESCE(?, typing_exp),
                    profession = COALESCE(?, profession)
                WHERE id = ?
            """, (updated_name, age_group, typing_exp, profession, user_id))
            conn.commit()
            cur.execute("SELECT * FROM users WHERE id = ?", (user_id,))
            row = cur.fetchone()
            conn.close()
            return dict(row)

    if email and auth_provider != 'guest':
        cur.execute("SELECT * FROM users WHERE email = ?", (email,))
        row = cur.fetchone()
        if row:
            existing = dict(row)
            # If a clean name is passed, always prioritize the user's real name
            if clean_name:
                updated_name = clean_name
            elif existing.get('name', '').startswith('User ') or existing.get('name', '') == fallback_name:
                updated_name = clean_name or existing.get('name') or fallback_name
            else:
                updated_name = existing.get('name')

            cur.execute("""
                UPDATE users 
                SET name = COALESCE(?, name),
                    age_group = COALESCE(?, age_group),
                    typing_exp = COALESCE(?, typing_exp),
                    profession = COALESCE(?, profession),
                    auth_provider = COALESCE(?, auth_provider)
                WHERE email = ?
            """, (updated_name, age_group, typing_exp, profession, auth_provider, email))
            conn.commit()
            cur.execute("SELECT * FROM users WHERE email = ?", (email,))
            row = cur.fetchone()
            conn.close()
            return dict(row)

    new_id = user_id or ("usr_" + str(uuid.uuid4())[:8])
    user_name = clean_name or fallback_name or ("Patient " + new_id[-4:])
    cur.execute("""
        INSERT INTO users (id, email, name, age_group, typing_exp, profession, auth_provider)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (new_id, email or "", user_name, age_group or "18-35", typing_exp or "5+ years", profession or "General", auth_provider))
    conn.commit()
    conn.close()
    return {
        "id": new_id,
        "email": email or "",
        "name": user_name,
        "age_group": age_group or "18-35",
        "typing_exp": typing_exp or "5+ years",
        "profession": profession or "General",
        "auth_provider": auth_provider
    }

def update_user_profile(user_id, name=None, age_group=None, typing_exp=None, profession=None):
    if not user_id:
        return None
    conn = get_connection()
    cur = conn.cursor()
    clean_name = name.strip() if (name and isinstance(name, str) and name.strip()) else None
    
    cur.execute("""
        UPDATE users 
        SET name = COALESCE(?, name),
            age_group = COALESCE(?, age_group),
            typing_exp = COALESCE(?, typing_exp),
            profession = COALESCE(?, profession)
        WHERE id = ?
    """, (clean_name, age_group, typing_exp, profession, user_id))
    conn.commit()
    cur.execute("SELECT * FROM users WHERE id = ?", (user_id,))
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None

def save_session(session_id, features, risk_score, risk_level, user_id=None, session_num=1, status_label="Healthy Rhythm Baseline", composite_score=None):
    conn = get_connection()
    cur = conn.cursor()
    final_composite = int(composite_score) if composite_score is not None else int(risk_score)
    cur.execute("""
        INSERT INTO sessions (
            user_id, session_id, session_num, avg_hold, std_hold, avg_flight, std_flight,
            cv_hold, cv_flight, lr_asymmetry, keystroke_count, risk_score, risk_level, status_label, composite_score
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    """, (
        user_id or "guest",
        session_id,
        session_num,
        features.get('avg_hold', 0),
        features.get('std_hold', 0),
        features.get('avg_flight', 0),
        features.get('std_flight', 0),
        features.get('cv_hold', 0),
        features.get('cv_flight', 0),
        features.get('lr_asymmetry', 0),
        features.get('keystroke_count', 0),
        risk_score,
        risk_level,
        status_label,
        final_composite
    ))
    conn.commit()
    conn.close()
    print(f"[DB] Saved session {session_num} for user {user_id} - Typing Risk: {risk_score}, Composite: {final_composite}", flush=True)

def get_user_sessions(user_id):
    if not user_id:
        return []
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM sessions WHERE user_id = ? ORDER BY session_num ASC, created_at ASC", (user_id,))
    rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def seed_demo_account():
    """
    Seed a pre-populated Hackathon Demo User with 7 realistic weekly sessions.
    The live typing test will become Session 8/8 and unlock the Full Longitudinal Report!
    """
    create_tables()
    demo_id = "demo_patient_01"
    conn = get_connection()
    cur = conn.cursor()

    # Clear prior demo if any
    cur.execute("DELETE FROM sessions WHERE user_id = ?", (demo_id,))
    cur.execute("DELETE FROM users WHERE id = ?", (demo_id,))

    # Create Demo user
    cur.execute("""
        INSERT INTO users (id, email, name, age_group, typing_exp, auth_provider)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (demo_id, "demo.patient@typesense.ai", "Rajesh Kumar (Demo)", "46-60", "10+ years", "google"))

    # Synthetic 7 previous weekly sessions
    base_date = datetime.now() - timedelta(weeks=7)
    sample_data = [
        (1, 108.4, 38.2, 178.5, 92.1, 0.35, 0.51, 14.2, 94, 28, "LOW", "Healthy Rhythm Baseline"),
        (2, 110.1, 39.5, 182.0, 94.0, 0.36, 0.52, 15.0, 98, 29, "LOW", "Healthy Rhythm Baseline"),
        (3, 109.2, 37.8, 175.4, 88.6, 0.34, 0.50, 13.8, 102, 27, "LOW", "Healthy Rhythm Baseline"),
        (4, 111.5, 40.1, 184.2, 96.3, 0.36, 0.53, 16.1, 95, 31, "LOW", "Healthy Rhythm Baseline"),
        (5, 108.9, 38.0, 179.0, 90.5, 0.35, 0.51, 14.5, 96, 28, "LOW", "Healthy Rhythm Baseline"),
        (6, 110.0, 39.0, 180.5, 91.8, 0.35, 0.51, 15.2, 100, 29, "LOW", "Healthy Rhythm Baseline"),
        (7, 109.8, 38.5, 181.2, 93.4, 0.35, 0.52, 14.9, 97, 29, "LOW", "Healthy Rhythm Baseline"),
    ]

    for item in sample_data:
        s_num, a_hold, s_hold, a_fl, s_fl, cv_h, cv_f, lr, k_cnt, r_score, r_lvl, s_lbl = item
        s_date = base_date + timedelta(weeks=s_num-1)
        cur.execute("""
            INSERT INTO sessions (
                user_id, session_id, session_num, avg_hold, std_hold, avg_flight, std_flight,
                cv_hold, cv_flight, lr_asymmetry, keystroke_count, risk_score, risk_level, status_label, created_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        """, (
            demo_id, f"demo_s{s_num}", s_num, a_hold, s_hold, a_fl, s_fl,
            cv_h, cv_f, lr, k_cnt, r_score, r_lvl, s_lbl, s_date.strftime("%Y-%m-%d %H:%M:%S")
        ))

    conn.commit()
    conn.close()
    print("[DB] Demo account 'demo_patient_01' seeded with 7 sessions!", flush=True)
    return {"user_id": demo_id, "name": "Rajesh Kumar (Demo)", "sessions_count": 7}

def get_session_count():
    conn = get_connection()
    cur  = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM sessions")
    count = cur.fetchone()[0]
    conn.close()
    return count
