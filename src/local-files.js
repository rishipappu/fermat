/* What answering on the reader's own computer needs: llama.cpp, which runs the model, and the model itself.
   Each file is pinned to one version by its hash, so a changed or damaged download is never used.
   `node scripts/pin.mjs` prints the sizes and hashes after a version here is changed. */
const RELEASE = 'b12110';
const engine = (name, size, sha256) => ({
  url: `https://github.com/ggml-org/llama.cpp/releases/download/${RELEASE}/llama-${RELEASE}-bin-${name}`,
  size,
  sha256,
});
const model = (repo, revision, name, as, size, sha256) => ({
  url: `https://huggingface.co/${repo}/resolve/${revision}/${name}`,
  as,
  size,
  sha256,
});

module.exports = {
  engine: {
    version: RELEASE,
    /* the Windows and Linux ones use the graphics card through Vulkan, and the processor if there is none */
    files: {
      'win32-x64': engine('win-vulkan-x64.zip', 0, ''),
      'darwin-arm64': engine('macos-arm64.tar.gz', 0, ''),
      'darwin-x64': engine('macos-x64.tar.gz', 0, ''),
      'linux-x64': engine('ubuntu-vulkan-x64.tar.gz', 0, ''),
    },
  },
  models: [
    {
      id: 'qwen3.5-4b',
      name: 'Qwen 3.5 4B (best answers)',
      /* a computer with less memory starts with the smaller model */
      memory: 7e9,
      files: [
        model(
          'unsloth/Qwen3.5-4B-GGUF',
          'e87f176479d0855a907a41277aca2f8ee7a09523',
          'Qwen3.5-4B-Q4_K_M.gguf',
          'model.gguf',
          2740937888,
          '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
        ),
        model(
          'unsloth/Qwen3.5-4B-GGUF',
          'e87f176479d0855a907a41277aca2f8ee7a09523',
          'mmproj-F16.gguf',
          'pictures.gguf',
          672423616,
          'cd88edcf8d031894960bb0c9c5b9b7e1fea6ebee02b9f7ce925a00d12891f864',
        ),
      ],
    },
    {
      id: 'qwen3.5-2b',
      name: 'Qwen 3.5 2B (smaller and faster, weaker at math)',
      memory: 0,
      files: [
        model(
          'unsloth/Qwen3.5-2B-GGUF',
          'f6d5376be1edb4d416d56da11e5397a961aca8ae',
          'Qwen3.5-2B-Q4_K_M.gguf',
          'model.gguf',
          1280835840,
          'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
        ),
        model(
          'unsloth/Qwen3.5-2B-GGUF',
          'f6d5376be1edb4d416d56da11e5397a961aca8ae',
          'mmproj-F16.gguf',
          'pictures.gguf',
          668227264,
          '7035e9cb8d7c6a9681d07eef9a364783e86ea4cd73faab2eabb4f43a101830c7',
        ),
      ],
    },
  ],
};
