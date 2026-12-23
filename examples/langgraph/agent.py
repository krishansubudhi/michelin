"""A tiny order-support agent on LangGraph (LangChain's create_agent builds the graph). One question per call:

    python3 agent.py "Where is my order 1042?"

MODEL picks the model, e.g. openai:gpt-4.1-mini (default) or anthropic:claude-haiku-4-5.
"""

import os
import sys

from langchain.agents import create_agent
from langchain.tools import tool

ORDERS = {
    "1042": "shipped on Dec 18 via UPS, tracking number 1Z999AA10123456784",
    "1043": "cancelled and refunded on Dec 15",
}


@tool
def get_order(order_id: str) -> str:
    """Look up the status of an order by its number."""
    return ORDERS.get(order_id.strip("# "), "no order with that number")


graph = create_agent(
    os.environ.get("MODEL", "openai:gpt-4.1-mini"),
    tools=[get_order],
    system_prompt="You are a store's support agent. Use get_order for any order question. Never guess a status.",
)

if __name__ == "__main__":
    state = graph.invoke({"messages": [{"role": "user", "content": sys.argv[1]}]})
    print(state["messages"][-1].content)
