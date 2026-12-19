from openai import OpenAI

client = OpenAI()
MODEL = "gpt-4o"  # default
resp = client.chat.completions.create(model="gpt-3.5-turbo", messages=[])
# gpt-4 is mentioned in a comment only
PRICES = {
    "gpt-4o-mini": {"input_cost_per_1k": 0.00015, "output_cost_per_1k": 0.0009},
}
claude = "claude-3-5-sonnet-20241022"
ok = "gpt-4o-transcribe"
