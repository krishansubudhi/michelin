"""A tiny order-support agent on the OpenAI Agents SDK. One question per call:

    python3 agent.py "Where is my order 1042?"
"""

import os
import sys

from agents import Agent, Runner, function_tool

ORDERS = {
    "1042": "shipped on Dec 18 via UPS, tracking number 1Z999AA10123456784",
    "1043": "cancelled and refunded on Dec 15",
}


@function_tool
def get_order(order_id: str) -> str:
    """Look up the status of an order by its number."""
    return ORDERS.get(order_id.strip("# "), "no order with that number")


agent = Agent(
    name="Support",
    instructions="You are a store's support agent. Use get_order for any order question. Never guess a status.",
    tools=[get_order],
    model=os.environ.get("MODEL", "gpt-4.1-mini"),
)

if __name__ == "__main__":
    print(Runner.run_sync(agent, sys.argv[1]).final_output)
