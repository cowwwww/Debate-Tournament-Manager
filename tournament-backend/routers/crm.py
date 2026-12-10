from fastapi import APIRouter, HTTPException
from database import get_pb_client
from pydantic import BaseModel
from typing import Optional

router = APIRouter()

class SyncJudgeRequest(BaseModel):
    member_id: str
    team_name: str
    team_id: str

@router.post("/judges/sync")
def sync_judge(req: SyncJudgeRequest):
    pb = get_pb_client()
    try:
        # Fetch member via SDK
        rec = pb.collection("team_members").get_one(req.member_id)
        # Fetch existing judges via SDK to avoid duplicates
        existing_judges = pb.collection("judges").get_full_list()
        
        name = rec.name if hasattr(rec, "name") else ""
        experience = rec.experience if hasattr(rec, "experience") else ""
        contact = rec.contact if hasattr(rec, "contact") else ""
        
        # Check if judge exists
        exists = any(j.fullName == name for j in existing_judges) if isinstance(existing_judges, list) else False
        
        if not exists:
            judge_data = {
                "fullName": name,
                "experience": experience,
                "phone": contact,
                "wechatId": contact,
                "judgeTypes": ["随队评委"],
                "status": "approved",
                "obligationsLeft": 3,
                "totalObligations": 3,
                "teamId": req.team_id,
                "teamName": req.team_name,
            }
            new_judge = pb.collection("judges").create(judge_data)
            return {"status": "success", "message": "Judge created successfully", "judge_id": getattr(new_judge, "id", None)}
            
        return {"status": "skipped", "message": "Judge already exists"}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
