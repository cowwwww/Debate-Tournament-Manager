import os
from pathlib import Path
from dotenv import load_dotenv
from pocketbase import PocketBase

load_dotenv(Path(__file__).resolve().parents[1] / ".env.local")

POCKETBASE_URL = os.getenv("POCKETBASE_URL", "https://pocketbase-production-fa83.up.railway.app")
PB_ADMIN_EMAIL = os.getenv("PB_ADMIN_EMAIL")
PB_ADMIN_PASSWORD = os.getenv("PB_ADMIN_PASSWORD")

def get_pb_client() -> PocketBase:
    pb = PocketBase(POCKETBASE_URL)
    
    # In a full setup, the backend would authenticate as an admin to bypass collection rules
    # if PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD:
    #     pb.admins.auth_with_password(PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD)
    
    return pb
