import sqlite3, os

# Set DB path relative to this file's directory
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "typesense.db")

def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def create_tables():
    conn = get_connection()
    conn.cursor().execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id       TEXT NOT NULL,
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
            created_at       DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()
    print("[DB] Tables created successfully.")

def save_session(session_id, features, risk_score, risk_level):
    conn = get_connection()
    conn.cursor().execute("""
        INSERT INTO sessions (
            session_id, avg_hold, std_hold, avg_flight, std_flight,
            cv_hold, cv_flight, lr_asymmetry, keystroke_count, risk_score, risk_level
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    """, (
        session_id,
        features.get('avg_hold',0), features.get('std_hold',0),
        features.get('avg_flight',0), features.get('std_flight',0),
        features.get('cv_hold',0), features.get('cv_flight',0),
        features.get('lr_asymmetry',0), features.get('keystroke_count',0),
        risk_score, risk_level
    ))
    conn.commit()
    conn.close()
    print(f"[DB] Session {session_id} saved - Risk: {risk_level} ({risk_score})", flush=True)

def get_all_sessions():
    conn = get_connection()
    cur  = conn.cursor()
    cur.execute("SELECT * FROM sessions ORDER BY created_at DESC")
    rows = cur.fetchall()
    conn.close()
    return [dict(row) for row in rows]

def get_session_count():
    conn = get_connection()
    cur  = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM sessions")
    count = cur.fetchone()[0]
    conn.close()
    return count
