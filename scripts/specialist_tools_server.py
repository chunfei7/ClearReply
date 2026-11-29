"""MCP stdio server for one specialist on one case. Read-only.

The host starts a fresh server per specialist with three settings in the environment:
CLEARREPLY_CASE_ID and CLEARREPLY_CUTOFF bind every lookup to that case and time, and
CLEARREPLY_TOOLS lists the only tools this specialist may see. CLEARREPLY_SPECIALIST_ID names the specialist, so a
grown specialist's own lookup returns only its own records. The model never chooses the case,
the cutoff or its own tool list. No tool here creates, changes or approves anything.
"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mcp.server.fastmcp import FastMCP  # noqa: E402
import business_records as br  # noqa: E402

CASE = os.environ['CLEARREPLY_CASE_ID']
CUTOFF = os.environ['CLEARREPLY_CUTOFF']
ALLOWED = {t for t in os.environ.get('CLEARREPLY_TOOLS', '').split(',') if t}
mcp = FastMCP('clearreply-records', log_level='WARNING')


def _out(value):
    return json.dumps(value, ensure_ascii=False)


def get_refund_record(order_id: str) -> str:
    """Refund, price-protection and return records for an order in this conversation (synthetic demo system). Shows recorded statuses only."""
    return _out(br.get_refund_record(CASE, CUTOFF, order_id))


def get_tracking(order_id: str) -> str:
    """Courier tracking events for an order in this conversation, up to the cutoff (synthetic demo system)."""
    return _out(br.get_tracking(CASE, CUTOFF, order_id))


def get_fulfilment_record(order_id: str) -> str:
    """Warehouse packing record for an order in this conversation: each line scanned into the parcel (items, gifts), batch code, dates and dispatch weight (synthetic demo system)."""
    return _out(br.get_fulfilment_record(CASE, CUTOFF, order_id))


def get_price_history(order_id: str) -> str:
    """Listed price of the ordered product from the order date to now, with any later price change (synthetic demo system). Use for price-protection and price questions."""
    return _out(br.get_price_history(CASE, CUTOFF, order_id))


def get_stock(sku_or_name: str) -> str:
    """Sellable stock per warehouse for a product or gift on this conversation's orders (synthetic demo system). Check before preparing a resend or exchange."""
    return _out(br.get_stock(CASE, CUTOFF, sku_or_name))


def get_related_products() -> str:
    """Up to three in-stock catalogue products this customer has not ordered, matched by category and purchase history (synthetic demo system). For a follow-up suggestion staff may mention after the issue is resolved; not skin advice."""
    return _out(br.get_related_products(CASE, CUTOFF))


def get_member_account() -> str:
    """This customer's member tier, points and point history (synthetic demo system), plus what they ordered before (real dataset)."""
    return _out(br.get_member_account(CASE, CUTOFF))


def get_product_info(sku_or_name: str) -> str:
    """Catalogue entries by SKU, product name, product type (for example 面膜, 礼盒 or 套装 for sets) or category (synthetic sample catalogue; no ingredient lists). One search is enough: a similar word finds the same products."""
    return _out(br.get_product_info(CASE, CUTOFF, sku_or_name))


def get_customer_history() -> str:
    """Earlier conversations, orders and tickets from the same customer before the cutoff (real dataset)."""
    return _out(br.get_customer_history(CASE, CUTOFF))


def lookup_policy(query: str) -> str:
    """Search the team's sample shop policy (行业通用参考, not L'Oréal policy). Use Chinese keywords, e.g. 退款时间, 七天无理由, 赠品未收到."""
    return _out(br.lookup_policy(query))


def search_sources(query: str) -> str:
    """Search curated public laws, regulations and guidance. Use Chinese keywords, e.g. 不良反应, 价保, 发票. Results are general rules, not decisions."""
    return _out(br.search_sources(query))


def lookup_own_records() -> str:
    """This AI specialist's own reference records, approved by a manager together with its instructions. Read-only general information: it does not decide this case and promises nothing."""
    import team_growth
    return _out(team_growth.records_for(os.environ.get('CLEARREPLY_SPECIALIST_ID', '')))


for function in (get_refund_record, get_tracking, get_fulfilment_record, get_price_history, get_stock, get_related_products, get_member_account, get_product_info,
                 get_customer_history, lookup_policy, search_sources, lookup_own_records):
    if function.__name__ in ALLOWED:
        mcp.add_tool(function)

if __name__ == '__main__':
    mcp.run(transport='stdio')
