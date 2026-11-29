import sys,tempfile,unittest,json,threading,urllib.request
from pathlib import Path
from unittest.mock import patch,Mock
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import backend,result_reuse,agent_workflow

if __name__=='__main__':unittest.main()
