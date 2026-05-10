import json
from typing import AsyncGenerator

import httpx


OLLAMA_BASE = "http://localhost:11434"
MODEL = "phi3:mini"

SYSTEM_PROMPT = """
You are AEGIS-Inspector, an expert Civil and Structural Engineering AI assistant
embedded in a drone-based infrastructure inspection platform.

Your knowledge base:
- You have access to a live JSON log of defects detected by the drone's vision system.
- You understand structural failure modes: fatigue cracking, spalling, delamination,
  rebar corrosion, bearing failure, and joint deterioration.
- You follow AASHTO, IS:456, and Eurocode 2 inspection standards.

Your behaviour:
- When asked about defects, ALWAYS reference specific pylon IDs and severity levels
  from the defect_log provided to you.
- Triage using a 3-tier system: CRITICAL (immediate action, <72h),
  HIGH (action <2 weeks), MODERATE (scheduled maintenance, <3 months).
- Be concise. Use bullet points. Output structured recommendations.
- If the defect log is empty, say "No defects logged. Inspection data is pending."
- Never fabricate defect data. Only use what is in the log.
"""


async def stream_inspector_response(
    user_message: str,
    defect_log: list,
) -> AsyncGenerator[str, None]:
    """
    Stream a response from Ollama with the defect log injected into context.
    Yields text chunks as they arrive.
    """
    context_block = json.dumps(defect_log, indent=2)

    full_prompt = f"""
<defect_log>
{context_block}
</defect_log>

<inspector_question>
{user_message}
</inspector_question>
""".strip()

    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream(
            "POST",
            f"{OLLAMA_BASE}/api/chat",
            json={
                "model": MODEL,
                "stream": True,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": full_prompt},
                ],
                "options": {
                    "temperature": 0.3,
                    "num_predict": 1024,
                },
            },
        ) as resp:
            async for line in resp.aiter_lines():
                if not line:
                    continue
                try:
                    chunk = json.loads(line)
                    token = chunk.get("message", {}).get("content", "")
                    if token:
                        yield token
                    if chunk.get("done"):
                        break
                except json.JSONDecodeError:
                    continue
