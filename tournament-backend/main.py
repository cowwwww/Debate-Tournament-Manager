from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routers import crm

app = FastAPI(title="ADA Debate Tournament Engine", version="1.0.0")

# Setup CORS to allow the frontend to access these endpoints
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict this to the specific frontend origin(s)
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/health")
def health_check():
    return {"status": "ok", "message": "Tournament Engine is running!"}

# Include routers here as modules are built
app.include_router(crm.router, prefix="/api/crm", tags=["CRM"])


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
