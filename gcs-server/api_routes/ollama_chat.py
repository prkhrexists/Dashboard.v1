import json
from typing import List, Optional

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from services.ollama_service import stream_inspector_response


router = APIRouter(prefix="/api/chat", tags=["ai"])

DEFECT_LOG = [
    {
        "id": "DEF-001",
        "pylon_id": "A3",
        "type": "crack",
        "severity": "CRITICAL",
        "ssim_score": 0.61,
        "change_pct": 34.2,
        "timestamp": "2025-07-11T09:22:00Z",
        "notes": "Structural hairline crack spanning 2.1m on north face.",
    },
    {
        "id": "DEF-002",
        "pylon_id": "B1",
        "type": "spall",
        "severity": "HIGH",
        "ssim_score": 0.78,
        "change_pct": 15.8,
        "timestamp": "2025-07-11T09:35:00Z",
        "notes": "Concrete spalling, rebar exposed over 0.4 m^2.",
    },
    {
        "id": "DEF-003",
        "pylon_id": "C2",
        "type": "corrosion",
        "severity": "MODERATE",
        "ssim_score": 0.88,
        "change_pct": 8.1,
        "timestamp": "2025-07-11T09:48:00Z",
        "notes": "Surface corrosion on west face brackets.",
    },
]


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    history: Optional[List[ChatMessage]] = []


@router.post("/inspector")
async def chat_with_inspector(body: ChatRequest):
    """SSE streaming endpoint - returns AI tokens as they are generated."""

    async def token_stream():
        async for token in stream_inspector_response(body.message, DEFECT_LOG):
            yield f"data: {json.dumps({'token': token})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        token_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Access-Control-Allow-Origin": "*",
        },
    )


@router.get("/defect-log")
async def get_defect_log():
    return DEFECT_LOG
