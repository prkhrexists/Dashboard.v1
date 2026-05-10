from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import List, Optional
import json
import asyncio

router = APIRouter(prefix="/api/chat", tags=["ai"])

DEFECT_LOG = [
    {
        "id": "DEF-001",
        "pylon_id": "A3",
        "type": "crack",
        "severity": "CRITICAL",
        "ssim_score": 0.61,
        "change_pct": 34.2,
        "notes": "Structural hairline crack spanning 2.1m on north face.",
    },
    {
        "id": "DEF-002",
        "pylon_id": "B1",
        "type": "spall",
        "severity": "HIGH",
        "ssim_score": 0.78,
        "change_pct": 15.8,
        "notes": "Concrete spalling, rebar exposed over 0.4m².",
    },
    {
        "id": "DEF-003",
        "pylon_id": "C2",
        "type": "corrosion",
        "severity": "MODERATE",
        "ssim_score": 0.88,
        "change_pct": 8.1,
        "notes": "Surface corrosion on west face brackets.",
    },
]

MOCK_RESPONSE = (
    "Based on the current defect log analysis:\n\n"
    "**CRITICAL — Pylon A3** requires immediate structural assessment "
    "within 72 hours. The 2.1m hairline crack has a 34.2% change area "
    "(SSIM: 0.61) indicating rapid deterioration.\n\n"
    "**HIGH — Pylon B1** needs repair within 2 weeks. Rebar exposure "
    "over 0.4m² accelerates corrosion risk.\n\n"
    "**MODERATE — Pylon C2** can be scheduled for next maintenance cycle "
    "within 3 months.\n\n"
    "Recommend prioritising: A3 → B1 → C2."
)


class ChatRequest(BaseModel):
    message: str
    history: Optional[List] = []


@router.get("/defect-log")
async def get_defect_log():
    return DEFECT_LOG


@router.post("/inspector")
async def chat_with_inspector(body: ChatRequest):
    async def mock_stream():
        try:
            import httpx

            async with httpx.AsyncClient(timeout=5) as client:
                await client.get("http://localhost:11434/api/tags")

            async with httpx.AsyncClient(timeout=120) as client:
                async with client.stream(
                    "POST",
                    "http://localhost:11434/api/chat",
                    json={
                        "model": "phi3:mini",
                        "stream": True,
                        "messages": [
                            {
                                "role": "system",
                                "content": "You are an expert civil engineering inspector AI. Use the defect log provided to answer questions precisely.",
                            },
                            {
                                "role": "user",
                                "content": f"Defect log: {json.dumps(DEFECT_LOG)}\n\nQuestion: {body.message}",
                            },
                        ],
                    },
                ) as resp:
                    async for line in resp.aiter_lines():
                        if not line:
                            continue
                        try:
                            chunk = json.loads(line)
                            token = chunk.get("message", {}).get("content", "")
                            if token:
                                yield f"data: {json.dumps({'token': token})}\n\n"
                            if chunk.get("done"):
                                break
                        except Exception:
                            continue
        except Exception:
            for word in MOCK_RESPONSE.split(" "):
                yield f"data: {json.dumps({'token': word + ' '})}\n\n"
                await asyncio.sleep(0.04)
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        mock_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Access-Control-Allow-Origin": "*",
        },
    )
