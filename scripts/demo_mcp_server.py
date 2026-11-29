"""Actual MCP stdio server; fictional records only. No approval-granting tool."""
from mcp.server.fastmcp import FastMCP
import demo_store
mcp=FastMCP('ClearReply synthetic refund system')

@mcp.tool()
def get_refund_status(order_id: str, as_of: str, scenario: str='delayed') -> dict:
    """Read a fictional refund status at the fixed replay cutoff. Never infer arrival time."""
    return demo_store.get_refund_status(order_id,as_of,scenario)

@mcp.tool()
def create_investigation_ticket(proposal_id: str) -> dict:
    """Create a mock ticket ONLY for an existing staff-approved proposal. Idempotent."""
    return demo_store.create_investigation_ticket(proposal_id)

if __name__=='__main__': mcp.run(transport='stdio')
