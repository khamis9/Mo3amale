// Read-only public deployment discovery. No inference calls or credentials.
const models = [
  "PaddlePaddle/PaddleOCR-VL-1.6",
  "Qwen/Qwen3-VL-8B-Instruct",
  "Qwen/Qwen3-32B",
  "BAAI/bge-m3",
  "meta-llama/Llama-Prompt-Guard-2-86M",
];
let failed = false;
for (const model of models) {
  try {
    const response = await fetch(`https://huggingface.co/api/models/${model}?expand=inferenceProviderMapping`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json();
    const mapping = body.inferenceProviderMapping ?? {};
    console.log(JSON.stringify({ model, providers: mapping }));
  } catch {
    failed = true;
    console.error(JSON.stringify({ model, error: "Model metadata unavailable; no inference attempted." }));
  }
}
if (failed) process.exitCode = 1;
