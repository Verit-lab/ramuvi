#!/usr/bin/env python3
"""Opt-in local I9-D experiment. Requires an isolated synthetic stack and pg_stat_statements.
No production hosts accepted; no flags, schema or product behavior changed.
"""
import argparse
import base64
import concurrent.futures
import gzip
import json
import math
import os
import random
import statistics
import struct
import zlib
import subprocess
import time
import uuid
from pathlib import Path
import requests

API = "http://127.0.0.1:18140"
PG = "ramuvi-v0134-i9d-bench-postgres-1"
BE = "ramuvi-v0134-i9d-bench-backend-1"
STAMP = uuid.uuid4().hex[:10]

def sql(q):
    return subprocess.check_output(["docker", "exec", PG, "psql", "-U", "arena", "-d", "arena_dev", "-At", "-v", "ON_ERROR_STOP=1", "-c", q], text=True).strip()

def run(session, method, path, **kw):
    r = session.request(method, API + path, timeout=30, **kw)
    if not r.ok:
        raise RuntimeError(f"{method} {path}: HTTP {r.status_code}: {r.text[:400]}")
    return r

def js(session, method, path, **kw):
    return run(session, method, path, **kw).json()

def document(size, seed):
    rnd = random.Random(seed)
    doc = {"version":1, "title":f"Benchmark {STAMP} {seed}", "states":[{"id":"capacity","kind":"integer","min":0,"max":100,"initial":50}], "components":[{"id":"range","kind":"range","state":"capacity","label":"Capacidade"}]}
    if size == "long":
        # Deterministic mixed text with escape-heavy characters and nonuniform words.
        for n in range(33):
            text = ''.join(rnd.choices('abcdefghijklmnopqrstuvxyz0123456789     "\\', k=1650))
            component = {"id":f"t{n}","kind":"text","text":text}
            doc["components"].append(component)
            if len(json.dumps(doc, ensure_ascii=False,separators=(",",":")).encode()) > 63000:
                doc["components"].pop()
                break
    return doc

def stats():
    # Exclude this observer's SELECT and transaction-control statements, count
    # top-level SQL sent to the isolated database, not internal trigger statements.
    return json.loads(sql("""select coalesce(json_agg(json_build_object('calls',calls,'query',query)), '[]')
      from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database())
      and query not ilike '%pg_stat_statements%' and query !~* '^(BEGIN|COMMIT|ROLLBACK|SET |SHOW )'"""))

def snapshot_sizes():
    return { "db_bytes":int(sql("select pg_database_size(current_database())")),
      "revision_bytes":int(sql("select coalesce(sum(size_bytes),0) from interactive_resource_revisions")),
      "revision_count":int(sql("select count(*) from interactive_resource_revisions")),
      "binding_count":int(sql("select count(*) from journey_interactive_bindings")),
      "media_bytes":int(subprocess.check_output(["docker","exec",BE,"sh","-c","du -sk /var/lib/ramuvi/media | cut -f1"],text=True).strip())*1024,
      "dump_bytes":len(subprocess.check_output(["docker","exec",PG,"pg_dump","-U","arena","-d","arena_dev","-Fc"]))}

def mem():
    return subprocess.check_output(["docker","stats","--no-stream","--format","{{.Name}} {{.MemUsage}}",BE,PG],text=True).strip()

def main():
    p=argparse.ArgumentParser(); p.add_argument("--output",type=Path,required=True); p.add_argument("--samples",type=int,default=20); p.add_argument("--reuse",type=Path); p.add_argument("--media",action="store_true"); p.add_argument("--render",action="store_true"); args=p.parse_args()
    if not 5 <= args.samples <= 100: p.error("samples 5..100")
    assert sql("select current_database()")=="arena_dev"
    assert sql("select count(*) from pg_extension where extname='pg_stat_statements'")=="1"
    assert subprocess.check_output(["docker","inspect","--format","{{index .Config.Labels \"com.docker.compose.project\"}}",BE],text=True).strip()=="ramuvi-v0134-i9d-bench"
    t=requests.Session()
    csrf=js(t,"GET","/api/auth/csrf")["token"]
    js(t,"POST","/api/auth/login",headers={"X-XSRF-TOKEN":csrf},json={"username":"professor","password":os.environ["RAMUVI_BENCH_PASSWORD"]})
    h={"X-XSRF-TOKEN":js(t,"GET","/api/auth/csrf")["token"]}
    before=snapshot_sizes()
    previous=json.loads(args.reuse.read_text()) if args.reuse else None
    if previous:
        stamp=previous["stamp"]
        if len(stamp)!=10 or any(ch not in "0123456789abcdef" for ch in stamp): raise ValueError("invalid synthetic fixture")
        cid=sql("select id from classrooms where name='I9D sintético "+stamp+"'")
        registration="I9D-"+stamp
        student_id=sql("select id from students where registration='"+registration+"'")
        uuid.UUID(cid); uuid.UUID(student_id)
        student={"id":student_id}
    else:
        classroom=js(t,"POST","/api/classrooms",headers=h,json={"name":"I9D sintético "+STAMP,"code":None})
        cid=classroom["id"]; registration="I9D-"+STAMP
        student=js(t,"POST","/api/students",headers=h,json={"name":"Aluno benchmark","registration":registration})
        run(t,"POST",f"/api/classrooms/{cid}/students/{student['id']}",headers=h)
    session=js(t,"POST","/api/sessions",headers=h,json={"classroomId":cid,"title":"Benchmark I9D","presentStudentIds":[student["id"]]})
    code=js(t,"GET",f"/api/sessions/{session['id']}/join-code")["code"]
    s=requests.Session()
    claim={"X-Study-Token":js(s,"POST",f"/api/join/{code}",json={"identity":registration,"rememberDevice":True})["deviceToken"]}
    if previous:
        fixtures=previous["fixture"]
        asset={"sizeBytes":previous["asset_bytes"]}
        for f in fixtures:
            uuid.UUID(f["id"]); uuid.UUID(f["stage"])
    else:
        # One common synthetic medium. Valid PNG; actual server re-encoding size recorded.
        png=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=")
        asset=js(t,"POST","/api/media/assets",headers=h,files={"file":("benchmark.png",png,"image/png")})
        fixtures=[]
        for size in ("short","long"):
            pins=[js(t,"POST","/api/library/interactive",headers=h,json=document(size,i+(100 if size=="long" else 0))) for i in range(8)]
            pin_sizes=[pin["sizeBytes"] for pin in pins]
            print("pins",size,pin_sizes,flush=True)
            # Eight stages throughout; only number of pins and text size vary.
            text="# Teoria de benchmark\n\n"+("Exemplo didático.\n\n" if size=="short" else ("Parágrafo de referência para leitura. "*25+"\n\n")*120)+f"\n![Figura]({asset['reference']})"
            resource=js(t,"POST","/api/library/resources",headers=h,json={"title":"Teoria "+size+" "+STAMP,"body":text,"format":"MARKDOWN","sourceType":"MANUAL"})
            for label,total in (("0",0),("1",1),("8",8),("64",64)):
                j=js(t,"POST","/api/journeys",headers=h,json={"classroomId":cid,"title":f"I9D {size} {label} {STAMP}","stages":[{"title":f"Etapa {i+1}","sectionTitle":"Capítulo","itemType":"CONTENT","unlockRule":"IMMEDIATE","completionRule":"MANUAL","learningResourceId":resource["id"]} for i in range(8)]})
                jid=j["id"]; stage=j["stages"][0]["id"]
                for i,st in enumerate(j["stages"]):
                    n=min(8,max(0,total-i*8))
                    if not n: continue
                    path=f"/api/journeys/{jid}/stages/{st['id']}/interactive"
                    v=js(t,"GET",path)
                    slots=[f"sim_{k+1}" for k in range(n)]
                    markdown=text+"\n\n"+"\n\n".join(f"```ramuvi-interactive\n{slot}\n```" for slot in slots)
                    js(t,"PUT",path+"/composition",headers=h,json={"expectedUpdatedAt":v["updatedAt"],"markdown":markdown,"bindings":[{"slot":slot,"resourceId":pins[k]["resourceId"],"revision":pins[k]["revision"]} for k,slot in enumerate(slots)]})
                start=time.perf_counter(); js(t,"POST",f"/api/journeys/{jid}/publish",headers=h); publish_ms=(time.perf_counter()-start)*1000
                redemption=js(t,"POST",f"/api/journeys/{jid}/redemption/enable",headers=h)
                js(s,"POST","/api/learn/journeys/redeem",headers=claim,json={"code":redemption["code"]})
                fixtures.append({"size":size,"slots":total,"id":jid,"stage":stage,"publish_ms":round(publish_ms,2),"pin_bytes":pin_sizes,"text_chars":len(text)})
    after=snapshot_sizes()
    results=[]
    for f in fixtures:
        for kind,path in (("index",f"/api/learn/journeys/{f['id']}"),("detail",f"/api/learn/journeys/{f['id']}/contents/{f['stage']}")):
            for _ in range(5): run(s,"GET",path,headers=claim)
            sql("select pg_stat_statements_reset()")
            lat=[]; response=None
            for _ in range(args.samples):
                start=time.perf_counter(); response=run(s,"GET",path,headers=claim); lat.append((time.perf_counter()-start)*1000)
            counts=stats()
            body=response.content
            payload=response.json()
            if kind=="detail":
                assert len(payload.get("interactive",[]))==min(8,f["slots"])
            else: assert "documentJson" not in response.text
            assert "no-store" in response.headers.get("Cache-Control","")
            row={**f,"kind":kind,"n":len(lat),"concurrency":1,"p50_ms":round(statistics.median(lat),2),"p95_ms":round(sorted(lat)[math.ceil(.95*len(lat))-1],2),"raw_bytes":len(body),"gzip_bytes":len(gzip.compress(body,compresslevel=6,mtime=0)),"sql_calls_per_request":round(sum(x["calls"] for x in counts)/len(lat),2),"revision_sql_calls_per_request":round(sum(x["calls"] for x in counts if "interactive_resource_revisions" in x["query"])/len(lat),2),"sql":counts}
            results.append(row)
            print(json.dumps({k:v for k,v in row.items() if k!="sql"}),flush=True)
    # 4 independent HTTP sessions, same authorized identity, warmed; latency only
    # (no per-client attribution of the shared SQL counters).
    parallel=[]
    for f in [fixtures[4],fixtures[-1]]:
        path=f"/api/learn/journeys/{f['id']}/contents/{f['stage']}"
        def batch(_):
            with requests.Session() as client:
                lat=[]
                for _ in range(10):
                    start=time.perf_counter(); run(client,"GET",path,headers=claim); lat.append((time.perf_counter()-start)*1000)
                return lat
        start=time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            lat=[v for group in ex.map(batch,range(4)) for v in group]
        parallel.append({"slots":f["slots"],"n":len(lat),"concurrency":4,"p50_ms":round(statistics.median(lat),2),"p95_ms":round(sorted(lat)[math.ceil(.95*len(lat))-1],2),"wall_ms":round((time.perf_counter()-start)*1000,2)})
    out={"stamp":previous["stamp"] if previous else STAMP,"samples":args.samples,"fixture":fixtures,"asset_bytes":asset["sizeBytes"],"storage_before":before,"storage_after":after,"memory_after":mem(),"results":results,"parallel":parallel,"environment":{"cpu":next(x.strip() for x in Path("/proc/cpuinfo").read_text().splitlines() if x.startswith("model name")),"ram_kb":next(x for x in Path("/proc/meminfo").read_text().splitlines() if x.startswith("MemTotal")),"postgres":sql("show server_version"),"backend_image":subprocess.check_output(["docker","inspect","--format","{{.Image}}",BE],text=True).strip()}}
    if args.media:
        # Valid near-limit RGB PNG, deterministic incompressible synthetic pixels.
        def chunk(kind, payload):
            return struct.pack(">I",len(payload))+kind+payload+struct.pack(">I",zlib.crc32(kind+payload))
        width=height=1800
        rnd=random.Random(20261128)
        pixels=b"".join(b"\0"+rnd.randbytes(width*3) for _ in range(height))
        png=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",width,height,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(pixels,1))+chunk(b"IEND",b"")
        image=js(t,"POST","/api/media/assets",headers=h,files={"file":("near-limit.png",png,"image/png")})
        text="# Material extenso\n\n"+("Parágrafo de referência. "*40+"\n\n")*235+f"\n![Imagem extensa]({image['reference']})"
        res=js(t,"POST","/api/library/resources",headers=h,json={"title":"I9D near limit "+STAMP,"body":text,"format":"MARKDOWN","sourceType":"MANUAL"})
        j=js(t,"POST","/api/journeys",headers=h,json={"classroomId":cid,"title":"I9D media "+STAMP,"stages":[{"title":f"Etapa {i+1}","sectionTitle":"Capítulo","itemType":"CONTENT","unlockRule":"IMMEDIATE","completionRule":"MANUAL","learningResourceId":res["id"]} for i in range(8)]})
        jid=j["id"]; stage=j["stages"][0]["id"]
        js(t,"POST",f"/api/journeys/{jid}/publish",headers=h)
        redemption=js(t,"POST",f"/api/journeys/{jid}/redemption/enable",headers=h)
        js(s,"POST","/api/learn/journeys/redeem",headers=claim,json={"code":redemption["code"]})
        path=f"/api/learn/journeys/{jid}/contents/{stage}/assets/{image['id']}"
        lat=[]
        for _ in range(10):
            start=time.perf_counter(); r=run(s,"GET",path,headers=claim); lat.append((time.perf_counter()-start)*1000)
            assert len(r.content)==image["sizeBytes"]
        out["near_limit_media"]={"uploaded_bytes":len(png),"stored_bytes":image["sizeBytes"],"text_chars_per_stage":len(text),"aggregate_text_chars":len(text)*8,"n":10,"p50_ms":round(statistics.median(lat),2),"p95_ms":round(max(lat),2),"storage_after":snapshot_sizes()}
    if args.render:
        # The browser process receives only a synthetic device token over stdin.
        # It never writes credentials to the output artifact.
        root=Path(__file__).resolve().parents[2]
        rendered=subprocess.run(["docker","run","--rm","--init","--network","host","--ipc","host","-i","-v",str(root)+":/workspace:ro","-w","/workspace/frontend","mcr.microsoft.com/playwright:v1.62.1-noble","node","e2e/support/i9d-render.mjs"],input=json.dumps({"origin":"http://127.0.0.1:13140","classroom":cid,"token":claim["X-Study-Token"],"fixtures":[fixtures[4],fixtures[-1]]}),text=True,capture_output=True,timeout=120,check=True)
        out["browser_render"]=json.loads(rendered.stdout)
    args.output.write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n")
    print("COMPLETE",args.output,flush=True)
    run(t,"POST",f"/api/sessions/{session['id']}/finish",headers=h)
if __name__=="__main__": main()
