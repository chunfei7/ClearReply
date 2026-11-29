"""Independent visual smoke check; --live makes one billable API call."""
import argparse
import json
import struct
import zlib
from backend import ROOT, OpenAI, qwen_config
from multimodal import evidence_content, image_part
from run_trace import RunTrace


def fixture_png():
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    rows = []
    for y in range(256):
        row = b''.join(bytes((220, 20, 20) if 64 <= x < 192 and 64 <= y < 192 else (255, 255, 255)) for x in range(256))
        rows.append(b'\x00' + row)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 256, 256, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(b''.join(rows))) + chunk(b'IEND', b'')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live', action='store_true')
    args = parser.parse_args()
    if not args.live:
        print('Offline fixture ready. Use --live to send one independent image to Qwen. No competition case is used.')
        return
    key, url, model = qwen_config()
    if not key or not url:
        raise SystemExit('Configure DASHSCOPE_API_KEY and DASHSCOPE_BASE_URL (or workspace ID) in the project .env first.')
    trace = RunTrace(ROOT, 'VISION_PLUMBING_FIXTURE', None, 'fixture')
    pixels = fixture_png()
    (trace.path.parent / 'fixture.png').write_bytes(pixels)
    try:
        result = trace.complete(OpenAI(api_key=key, base_url=url, max_retries=0, timeout=60), model=model, temperature=0, max_tokens=120, messages=[{'role': 'user', 'content': evidence_content('Describe the central shape and its colour in this image. One sentence in English.', [image_part(pixels, 'image/png')])}])
        response = result.choices[0].message.content
        trace.finish(result={'description': response, 'human_check': 'Expected a red square on a white background. This is a transport smoke check, not an accuracy benchmark.'})
        print(json.dumps({'description': response, 'trace': str(trace.path)}, ensure_ascii=False))
    except Exception as exc:
        trace.finish(error=exc)
        raise SystemExit('Vision check failed: ' + type(exc).__name__ + '. See local trace; do not share credentials.')


if __name__ == '__main__': main()
