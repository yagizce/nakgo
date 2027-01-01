"""Temporary PostgreSQL 17 on IPv4 loopback. Supply the local PostgreSQL bin directory."""
import os, secrets, socket, subprocess, sys, tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
bin_dir = Path(sys.argv[1]).resolve(strict=True)
env = {k:v for k,v in os.environ.items() if not k.upper().startswith(("PG","NAKGO_PG_"))}
password = secrets.token_hex(32)
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port = str(sock.getsockname()[1])
with tempfile.TemporaryDirectory(prefix="ng-privacy-",dir=env.get("TMPDIR")) as tmp:
    data = str(Path(tmp)/"data")
    def run(tool,*args,**options):
        subprocess.run([str(bin_dir/tool),*args],env=env,cwd=root,check=True,**options)
    with tempfile.NamedTemporaryFile(dir=tmp,delete_on_close=False) as pw:
        pw.write((password+"\n").encode())
        pw.close()
        run("initdb","-D",data,"-U","postgres","--auth=scram-sha-256","--no-locale","-E","UTF8",
            "--pwfile="+pw.name,stdout=subprocess.DEVNULL)
    try:
        run("pg_ctl","-D",data,"-l",str(Path(tmp)/"server.log"),"-o","-h 127.0.0.1 -p "+port,"-w","start")
        args = ["--test","--test-concurrency=1","tests/db/contact-limit.test.cjs"]
        if sys.argv[2:] == ["--capacity"]:
            args = ["ops/capacity/bench.cjs"]
        elif sys.argv[2:] == ["--writes"]:
            args += ["tests/db/api-v1-write.test.cjs","tests/db/api-v1-listings.test.cjs","tests/db/admin-health.test.cjs"]
        elif sys.argv[2:]:
            raise ValueError("Unknown test suite")
        subprocess.run(["node",*args],
                       cwd=root,check=True,timeout=240,env=dict(env,NAKGO_PG_HOST="127.0.0.1",
                       NAKGO_PG_PORT=port,NAKGO_PG_USER="postgres",NAKGO_PG_PASSWORD=password))
    finally:
        if (Path(data)/"postmaster.pid").exists():
            run("pg_ctl","-D",data,"-m","fast","-w","stop")
