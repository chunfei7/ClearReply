"""Host-to-tool communication uses real MCP stdio, not a direct function call."""
import asyncio
import json
import sys
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
import demo_store

async def _call(name, arguments):
    params=StdioServerParameters(command=sys.executable,args=[str(Path(__file__).with_name('demo_mcp_server.py'))],env={'CLEARREPLY_DEMO_STORE':str(demo_store.STORE)})
    async with stdio_client(params) as (read,write):
        async with ClientSession(read,write) as session:
            await session.initialize()
            available=await session.list_tools()
            result=await session.call_tool(name,arguments)
    if result.isError:
        raise RuntimeError(' '.join(c.text for c in result.content if c.type=='text'))
    value=result.structuredContent
    if value is None: value=json.loads(next(c.text for c in result.content if c.type=='text'))
    return {'transport':'MCP stdio','tool':name,'available_tools':[t.name for t in available.tools],'result':value}

def call(name, arguments):
    if name not in {'get_refund_status','create_investigation_ticket'}: raise ValueError('Unknown demo tool')
    return asyncio.run(asyncio.wait_for(_call(name,arguments),timeout=30))
