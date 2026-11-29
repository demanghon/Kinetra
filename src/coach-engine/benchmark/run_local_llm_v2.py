#!/usr/bin/env python3
"""
Kinetra Coach V2 Local Small LLM Benchmark (`Qwen2.5-1.5B-Instruct-Q4_K_M` via llama.cpp)
Feeds ONLY the deterministic JSON produced by `src/coach-engine` V1 (zero raw hallucination)
and benchmarks real local French narrative generation + latency for Pixel 9 Pro tier.
"""

import json
import time
from pathlib import Path
from llama_cpp import Llama

ROOT = Path(__file__).resolve().parents[3]
MODEL_PATH = ROOT / ".venv-ai/models/qwen2.5-1.5b-instruct-q4_k_m.gguf"
V1_PATH = ROOT / "fixtures/videos/analysis/real_coach_v1_output.json"
OUT_PATH = ROOT / "fixtures/videos/analysis/real_coach_v2_llm_output.json"

SYSTEM_PROMPT = (
    "Tu es le Coach golf visuel de l'application Kinetra. "
    "Tu reçois UNIQUEMENT un diagnostic JSON factuel déjà calculé par le moteur biomécanique V1. "
    "Règles strictes : réponds en français naturel, concis (3 phrases maximum, tutoie le golfeur), "
    "n'invente AUCUN chiffre absent du JSON, concentre-toi uniquement sur la priorité #1 et son exercice."
)


def run_prompt(llm: Llama, user_prompt: str, max_tokens: int = 160):
    t0 = time.perf_counter()
    res = llm.create_chat_completion(
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        max_tokens=max_tokens,
        temperature=0.25,
        top_p=0.9,
    )
    elapsed_s = time.perf_counter() - t0
    text = res["choices"][0]["message"]["content"].strip()
    comp_tokens = res.get("usage", {}).get("completion_tokens", 0)
    tps = round(comp_tokens / max(elapsed_s, 0.01), 1)
    return {"text": text, "elapsed_s": round(elapsed_s, 2), "tokens": comp_tokens, "tok_per_s": tps}


def main():
    v1 = json.loads(V1_PATH.read_text(encoding="utf-8"))
    print(f"Loading local mobile-tier LLM: {MODEL_PATH.name} ...")
    t_load = time.perf_counter()
    llm = Llama(model_path=str(MODEL_PATH), n_ctx=2048, n_threads=6, verbose=False)
    load_s = round(time.perf_counter() - t_load, 2)
    print(f"Loaded in {load_s}s")

    out = {
        "model": MODEL_PATH.name,
        "load_time_s": load_s,
        "shots": {},
        "session": {},
    }

    for key in ["dtl", "face_on", "face_on_ref"]:
        diag = v1["per_shot_v1"][key]
        compact = {
            "angle": key,
            "primary_focus": diag["primary_focus"],
            "secondary_focus": diag["secondary_focus"],
        }
        prompt = (
            "Reformule ce diagnostic V1 en un retour coach clair et encourageant (3 phrases max) :\n"
            + json.dumps(compact, ensure_ascii=False)
        )
        r = run_prompt(llm, prompt)
        out["shots"][key] = r
        print(f"\n[{key}] ({r['elapsed_s']}s · {r['tok_per_s']} tok/s)\n{r['text']}")

    sess_compact = {
        "primary_focus": v1["session_v1"]["primary_focus"],
        "secondary_focus": v1["session_v1"]["secondary_focus"],
        "summary": v1["session_v1"]["practice_session_summary"],
    }
    sess_prompt = (
        "Fais le débrief global de cette séance de practice en 3 phrases concises avec 1 seul objectif pour la suite :\n"
        + json.dumps(sess_compact, ensure_ascii=False)
    )
    rs = run_prompt(llm, sess_prompt, max_tokens=180)
    out["session"] = rs
    print(f"\n[SESSION] ({rs['elapsed_s']}s · {rs['tok_per_s']} tok/s)\n{rs['text']}")

    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved real V2 LLM output -> {OUT_PATH}")


if __name__ == "__main__":
    main()
