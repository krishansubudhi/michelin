"""A tiny order-support agent on the Claude Agent SDK. One question per call:

    python3 agent.py "Where is my order 1042?"
"""

import asyncio
import shutil
import sys

from claude_agent_sdk import ClaudeAgentOptions, ClaudeSDKClient, ResultMessage, create_sdk_mcp_server, tool

ORDERS = {
    "1042": "shipped on Dec 18 via UPS, tracking number 1Z999AA10123456784",
    "1043": "cancelled and refunded on Dec 15",
}


@tool("get_order", "Look up the status of an order by its number.", {"order_id": str})
async def get_order(args):
    status = ORDERS.get(str(args["order_id"]).strip("# "), "no order with that number")
    return {"content": [{"type": "text", "text": status}]}


async def main(question):
    cli = shutil.which("claude")  # your logged-in CLI, not the copy the SDK bundles
    if not cli:
        sys.exit("The claude CLI is not on your PATH. Install Claude Code, log in, then try again.")
    options = ClaudeAgentOptions(
        system_prompt="You are a store's support agent. Use get_order for any order question. Never guess a status.",
        mcp_servers={"shop": create_sdk_mcp_server(name="shop", version="1.0.0", tools=[get_order])},
        tools=[],  # no built-in tools (Bash, files, web): only the shop tool
        allowed_tools=["mcp__shop__get_order"],
        max_turns=4,
        cli_path=cli,
    )
    async with ClaudeSDKClient(options=options) as client:
        await client.query(question)
        async for message in client.receive_response():
            if isinstance(message, ResultMessage):
                print(message.result)


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1]))
