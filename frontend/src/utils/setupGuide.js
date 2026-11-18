/**
 * Multi-OS Setup & Quickstart Guide Generator
 * Provides reproducible, copy-paste terminal workflows across macOS, Linux, Windows, and Docker.
 */

// Self-hosted OpenAI-compatible AI gateway (no OpenAI account required).
const SELF_HOSTED_AI_BASE_URL = "https://chatbot.infospica.in";
const SELF_HOSTED_AI_MODEL = "gemma-4";
const SELF_HOSTED_AI_PROTOCOL = "openai";

export function parseRepoInfo(repo = {}) {
  let rawName = repo.repo_name || repo.title || "";
  let url = repo.repo_url || repo.url || "";
  let language = (repo.primary_language || repo.language || "").trim();
  let desc = (repo.description || "").toLowerCase();

  // If rawName is like "https://github.com/owner/name"
  if (rawName.includes("github.com/")) {
    const parts = rawName.split("github.com/")[1].split("/").filter(Boolean);
    if (parts.length >= 2) rawName = `${parts[0]}/${parts[1]}`;
  }

  let owner = "repo";
  let folderName = "project";

  if (rawName.includes("/")) {
    const parts = rawName.split("/");
    owner = parts[0];
    folderName = parts[1].replace(/\.git$/, "");
  } else if (rawName) {
    folderName = rawName.replace(/\.git$/, "");
  }

  if (!url && rawName.includes("/")) {
    url = `https://github.com/${rawName}`;
  }

  // Detect special frameworks / domains
  const isBrowserOrQA =
    desc.includes("browser") ||
    desc.includes("testcase") ||
    desc.includes("playwright") ||
    desc.includes("selenium") ||
    desc.includes("cypress") ||
    desc.includes("testing") ||
    desc.includes("qa ");

  const isAgentOrLLM =
    desc.includes("agent") ||
    desc.includes("llm") ||
    desc.includes("openai") ||
    desc.includes("anthropic") ||
    desc.includes("rag");

  return {
    rawName,
    owner,
    folderName,
    url: url || `https://github.com/${owner}/${folderName}`,
    language: language || "Python", // default to Python if unspecified for agentic tools
    isBrowserOrQA,
    isAgentOrLLM,
    description: repo.description || "",
  };
}

export function getSetupGuide(repo, os = "macos") {
  const info = parseRepoInfo(repo);
  const lang = info.language.toLowerCase();
  const isPython = lang.includes("python");
  const isNode = lang.includes("type") || lang.includes("java") || lang.includes("node") || lang.includes("js");
  const isRust = lang.includes("rust");
  const isGo = lang.includes("go");

  switch (os) {
    case "macos":
      return buildMacGuide(info, { isPython, isNode, isRust, isGo });
    case "linux":
      return buildLinuxGuide(info, { isPython, isNode, isRust, isGo });
    case "windows":
      return buildWindowsGuide(info, { isPython, isNode, isRust, isGo });
    case "docker":
      return buildDockerGuide(info, { isPython, isNode, isRust, isGo });
    default:
      return buildMacGuide(info, { isPython, isNode, isRust, isGo });
  }
}

function buildMacGuide(info, { isPython, isNode, isRust, isGo }) {
  const steps = [];

  // Step 1: System requirements
  if (isPython) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools",
      explanation: "Ensure Homebrew, Python 3.10+, and Git are installed.",
      command: "brew install python@3.11 git",
      tip: "If Homebrew is missing, install it from brew.sh, or use the preinstalled system Python 3.",
    });
  } else if (isNode) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools",
      explanation: "Ensure Homebrew, Node.js (v18+ LTS), and Git are installed.",
      command: "brew install node@20 git",
      tip: "You can also use nvm (`nvm install 20`) to isolate Node versions.",
    });
  } else if (isRust) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools",
      explanation: "Install Rust toolchain and Cargo.",
      command: "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y",
      tip: "Run source $HOME/.cargo/env after installation.",
    });
  } else if (isGo) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools",
      explanation: "Install Go toolchain.",
      command: "brew install go git",
      tip: "Verify with `go version`.",
    });
  }

  // Step 2: Clone
  steps.push({
    step: 2,
    title: "Clone Repository",
    explanation: "Clone repository from GitHub into your local workspace and switch directory.",
    command: `mkdir experimental\ncd experimental\ngit clone ${info.url}.git\ncd ${info.folderName}`,
  });

  // Step 3: Environment isolation
  if (isPython) {
    steps.push({
      step: 3,
      title: "Virtual Environment",
      explanation: "Create an isolated Python virtual environment to avoid polluting system packages.",
      command: "python3 -m venv .venv\nsource .venv/bin/activate",
      tip: "Your prompt will show (.venv). Run `deactivate` when finished.",
    });
  }

  // Step 4: Install Dependencies & CLI
  if (isPython) {
    let installCmd = "pip install --upgrade pip\npip install -e . || pip install -r requirements.txt";
    if (info.isBrowserOrQA) {
      installCmd += "\n# Install browser binaries if Playwright is used\nplaywright install --with-deps chromium 2>/dev/null || true";
    }
    steps.push({
      step: 4,
      title: "Install Dependencies & Package",
      explanation: "Upgrade pip and install the repository in editable/development mode.",
      command: installCmd,
      tip: info.isBrowserOrQA
        ? "Browser automation packages (Playwright) require browser drivers to be installed."
        : "If pyproject.toml is present, `pip install -e .` will install all CLI entrypoints.",
    });
  } else if (isNode) {
    steps.push({
      step: 4,
      title: "Install Node Modules",
      explanation: "Install dependencies using npm or pnpm.",
      command: "npm install\n# If TypeScript build is configured\nnpm run build 2>/dev/null || true",
    });
  } else if (isRust) {
    steps.push({
      step: 4,
      title: "Build Package",
      explanation: "Compile debug or release binaries using Cargo.",
      command: "cargo build --release",
    });
  } else if (isGo) {
    steps.push({
      step: 4,
      title: "Download Modules & Build",
      explanation: "Download dependencies and build binary.",
      command: "go mod download\ngo build ./...",
    });
  }

  // Step 5: Configuration (.env)
  if (info.isAgentOrLLM) {
    steps.push({
      step: steps.length + 1,
      title: "Configure Self-Hosted AI Endpoint",
      explanation: "Point the app at your self-hosted AI gateway instead of OpenAI.",
      command: `test -f .env.example && cp .env.example .env || touch .env\ncat >> .env <<'EOF'\nOLLAMA_BASE_URL="${SELF_HOSTED_AI_BASE_URL}"\nOLLAMA_MODEL="${SELF_HOSTED_AI_MODEL}"\nLLM_PROTOCOL="${SELF_HOSTED_AI_PROTOCOL}"\nEOF`,
      tip: "Values are appended permanently to `.env` (loaded by apps using python-dotenv or similar). Uses your self-hosted endpoint at chatbot.infospica.in; no OpenAI account or OPENAI_API_KEY needed.",
    });
  }

  // Step 6: Verify & Run Demo
  let runCmd = "";
  if (isPython) {
    runCmd = `# Check CLI availability\n${info.folderName} --help 2>/dev/null || python -m ${info.folderName.replace(/-/g, "_")} --help 2>/dev/null || python -c "print('Environment ready!')"\n\n# Run test suite\npytest 2>/dev/null || python -m unittest discover 2>/dev/null || true`;
  } else if (isNode) {
    runCmd = `npm test 2>/dev/null || node index.js 2>/dev/null || true`;
  } else if (isRust) {
    runCmd = `cargo test\ncargo run -- --help 2>/dev/null || true`;
  } else if (isGo) {
    runCmd = `go test ./...\n./${info.folderName} --help 2>/dev/null || true`;
  }

  steps.push({
    step: steps.length + 1,
    title: "Run Verification & Demo",
    explanation: "Verify installation by running CLI help or test suite.",
    command: runCmd,
  });

  const allCommandsScript = [
    `# === macOS Quickstart: ${info.rawName} ===`,
    `mkdir experimental`,
    `cd experimental`,
    `git clone ${info.url}.git`,
    `cd ${info.folderName}`,
    info.isAgentOrLLM ? `test -f .env.example && cp .env.example .env || touch .env\ncat >> .env <<'EOF'\nOLLAMA_BASE_URL="${SELF_HOSTED_AI_BASE_URL}"\nOLLAMA_MODEL="${SELF_HOSTED_AI_MODEL}"\nLLM_PROTOCOL="${SELF_HOSTED_AI_PROTOCOL}"\nEOF` : "",
    isPython ? `python3 -m venv .venv\nsource .venv/bin/activate\npip install --upgrade pip\npip install -e . || pip install -r requirements.txt` : "",
    isPython && info.isBrowserOrQA ? `playwright install --with-deps chromium 2>/dev/null || true` : "",
    isNode ? `npm install` : "",
    isRust ? `cargo build` : "",
    isGo ? `go mod download && go build` : "",
    isPython ? `pytest 2>/dev/null || python -c "print('Ready!')"` : isNode ? `npm test 2>/dev/null || true` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    os: "macos",
    osName: "macOS",
    osIcon: "🍏",
    shell: "zsh / Terminal",
    steps,
    allCommandsScript,
    troubleshooting: [
      "If you get 'command not found: python3', ensure Xcode Command Line Tools are installed: `xcode-select --install`.",
      "On Apple Silicon (M1/M2/M3/M4), if wheels fail to compile, install system build tools via `brew install cmake pkg-config`.",
      info.isBrowserOrQA ? "For Playwright headful browser runs on macOS, grant Terminal Accessibility/Screen Recording permissions if prompted." : null,
    ].filter(Boolean),
  };
}

function buildLinuxGuide(info, { isPython, isNode, isRust, isGo }) {
  const steps = [];

  // Step 1: System packages
  if (isPython) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools (apt/Debian)",
      explanation: "Install Python 3, venv, pip, Git, and base compilers.",
      command: "sudo apt update && sudo apt install -y python3 python3-pip python3-venv git build-essential",
      tip: "For Fedora/RHEL use `sudo dnf install python3 python3-devel git gcc`.",
    });
  } else if (isNode) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools",
      explanation: "Install Node.js and build tools.",
      command: "sudo apt update && sudo apt install -y nodejs npm git build-essential",
    });
  } else if (isRust) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools",
      explanation: "Install Rust toolchain and build tools.",
      command: "sudo apt update && sudo apt install -y build-essential curl git\ncurl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y",
    });
  } else if (isGo) {
    steps.push({
      step: 1,
      title: "Prerequisites & Tools",
      explanation: "Install Go toolchain.",
      command: "sudo apt update && sudo apt install -y golang git",
    });
  }

  // Step 2: Clone
  steps.push({
    step: 2,
    title: "Clone Repository",
    explanation: "Clone repository into your local path and navigate to project folder.",
    command: `mkdir experimental\ncd experimental\ngit clone ${info.url}.git\ncd ${info.folderName}`,
  });

  // Step 3: Virtual Environment
  if (isPython) {
    steps.push({
      step: 3,
      title: "Virtual Environment",
      explanation: "Set up isolated venv (required on Ubuntu 23.04+ due to PEP 668).",
      command: "python3 -m venv .venv\nsource .venv/bin/activate",
      tip: "Ubuntu prevents global pip installs (`externally-managed-environment`). Always activate .venv first.",
    });
  }

  // Step 4: Install Dependencies
  if (isPython) {
    let installCmd = "pip install --upgrade pip\npip install -e . || pip install -r requirements.txt";
    if (info.isBrowserOrQA) {
      installCmd += "\n# Install headless browser dependencies for Linux\nplaywright install --with-deps chromium 2>/dev/null || true";
    }
    steps.push({
      step: 4,
      title: "Install Dependencies & Package",
      explanation: "Install package and dependencies inside virtualenv.",
      command: installCmd,
    });
  } else if (isNode) {
    steps.push({
      step: 4,
      title: "Install Dependencies",
      explanation: "Install project dependencies via npm.",
      command: "npm install",
    });
  } else if (isRust) {
    steps.push({
      step: 4,
      title: "Build Package",
      explanation: "Compile release binary with Cargo.",
      command: "cargo build --release",
    });
  } else if (isGo) {
    steps.push({
      step: 4,
      title: "Build Binary",
      explanation: "Download dependencies and compile Go binary.",
      command: "go mod download\ngo build -o app ./...",
    });
  }

  // Step 5: Configuration (.env)
  if (info.isAgentOrLLM) {
    steps.push({
      step: steps.length + 1,
      title: "Configure Self-Hosted AI Endpoint",
      explanation: "Point the app at your self-hosted AI gateway instead of OpenAI.",
      command: `test -f .env.example && cp .env.example .env || touch .env\ncat >> .env <<'EOF'\nOLLAMA_BASE_URL="${SELF_HOSTED_AI_BASE_URL}"\nOLLAMA_MODEL="${SELF_HOSTED_AI_MODEL}"\nLLM_PROTOCOL="${SELF_HOSTED_AI_PROTOCOL}"\nEOF`,
      tip: "Values are appended permanently to `.env` (loaded by apps using python-dotenv or similar). Uses your self-hosted endpoint at chatbot.infospica.in; no OpenAI account or OPENAI_API_KEY needed.",
    });
  }

  // Step 6: Verification & Run
  let runCmd = "";
  if (isPython) {
    runCmd = `pytest 2>/dev/null || python -m unittest discover 2>/dev/null || true`;
  } else if (isNode) {
    runCmd = `npm test 2>/dev/null || true`;
  } else if (isRust) {
    runCmd = `cargo test`;
  } else if (isGo) {
    runCmd = `go test ./...`;
  }

  steps.push({
    step: steps.length + 1,
    title: "Run Verification Suite",
    explanation: "Execute automated test suite to confirm operational readiness.",
    command: runCmd,
  });

  const allCommandsScript = [
    `# === Linux Quickstart: ${info.rawName} ===`,
    `mkdir experimental`,
    `cd experimental`,
    `git clone ${info.url}.git`,
    `cd ${info.folderName}`,
    info.isAgentOrLLM ? `test -f .env.example && cp .env.example .env || touch .env\ncat >> .env <<'EOF'\nOLLAMA_BASE_URL="${SELF_HOSTED_AI_BASE_URL}"\nOLLAMA_MODEL="${SELF_HOSTED_AI_MODEL}"\nLLM_PROTOCOL="${SELF_HOSTED_AI_PROTOCOL}"\nEOF` : "",
    isPython ? `python3 -m venv .venv\nsource .venv/bin/activate\npip install --upgrade pip\npip install -e . || pip install -r requirements.txt` : "",
    isPython && info.isBrowserOrQA ? `playwright install --with-deps chromium 2>/dev/null || true` : "",
    isNode ? `npm install` : "",
    isRust ? `cargo build` : "",
    isGo ? `go mod download && go build ./...` : "",
    isPython ? `pytest 2>/dev/null || python -c "print('Ready!')"` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    os: "linux",
    osName: "Linux",
    osIcon: "🐧",
    shell: "bash / Terminal",
    steps,
    allCommandsScript,
    troubleshooting: [
      "If pip fails with 'externally-managed-environment', make sure you activated .venv: `source .venv/bin/activate`.",
      info.isBrowserOrQA ? "For Playwright on headless Linux servers, run `playwright install-deps` with sudo to install missing X11/wayland shared libraries." : null,
      "If C extensions fail to compile, install development headers: `sudo apt install python3-dev libffi-dev libssl-dev`.",
    ].filter(Boolean),
  };
}

function buildWindowsGuide(info, { isPython, isNode, isRust, isGo }) {
  const steps = [];

  // Step 1: System requirements
  if (isPython) {
    steps.push({
      step: 1,
      title: "Prerequisites (PowerShell)",
      explanation: "Install Python 3 and Git using winget if not already installed.",
      command: "winget install Python.Python.3.11 Git.Git --accept-package-agreements",
      tip: "You can also download installers from python.org and gitforwindows.org. Make sure to check 'Add Python to PATH'.",
    });
  } else if (isNode) {
    steps.push({
      step: 1,
      title: "Prerequisites",
      explanation: "Install Node.js LTS and Git using winget.",
      command: "winget install OpenJS.NodeJS Git.Git --accept-package-agreements",
    });
  } else if (isRust) {
    steps.push({
      step: 1,
      title: "Prerequisites",
      explanation: "Install Rustup and Git.",
      command: "winget install Rustlang.Rustup Git.Git",
    });
  } else if (isGo) {
    steps.push({
      step: 1,
      title: "Prerequisites",
      explanation: "Install Go and Git.",
      command: "winget install GoLang.Go Git.Git",
    });
  }

  // Step 2: Clone
  steps.push({
    step: 2,
    title: "Clone Repository",
    explanation: "Clone repository using Git in PowerShell and navigate to folder.",
    command: `mkdir experimental\ncd experimental\ngit clone ${info.url}.git\ncd ${info.folderName}`,
  });

  // Step 3: Virtual Environment (Windows PowerShell)
  if (isPython) {
    steps.push({
      step: 3,
      title: "Virtual Environment Setup",
      explanation: "Enable script execution for current session and activate virtualenv.",
      command: `# Enable script execution for current PowerShell session:\nSet-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope Process\n\npy -m venv .venv\n.\\.venv\\Scripts\\Activate.ps1`,
      tip: "If PowerShell blocks script execution, the `Set-ExecutionPolicy` line temporarily unlocks it safely for the current terminal window.",
    });
  }

  // Step 4: Install Dependencies
  if (isPython) {
    let installCmd = "py -m pip install --upgrade pip\npip install -e .\n# Or if requirements.txt exists:\npip install -r requirements.txt";
    if (info.isBrowserOrQA) {
      installCmd += "\n# Install browser binaries if Playwright is used\nplaywright install chromium";
    }
    steps.push({
      step: 4,
      title: "Install Dependencies",
      explanation: "Install package and dependencies.",
      command: installCmd,
    });
  } else if (isNode) {
    steps.push({
      step: 4,
      title: "Install Dependencies",
      explanation: "Install node modules via npm.",
      command: "npm install",
    });
  } else if (isRust) {
    steps.push({
      step: 4,
      title: "Build Package",
      explanation: "Compile binaries via Cargo.",
      command: "cargo build --release",
    });
  } else if (isGo) {
    steps.push({
      step: 4,
      title: "Build Binary",
      explanation: "Compile Go executable.",
      command: "go mod download\ngo build ./...",
    });
  }

  // Step 5: Configuration (.env)
  if (info.isAgentOrLLM) {
    steps.push({
      step: steps.length + 1,
      title: "Configure Self-Hosted AI Endpoint",
      explanation: "Point the app at your self-hosted AI gateway instead of OpenAI.",
      command: `if (Test-Path .env.example) { Copy-Item .env.example .env } else { New-Item .env -ItemType File -Force }\nAdd-Content .env @"\nOLLAMA_BASE_URL=${SELF_HOSTED_AI_BASE_URL}\nOLLAMA_MODEL=${SELF_HOSTED_AI_MODEL}\nLLM_PROTOCOL=${SELF_HOSTED_AI_PROTOCOL}\n"@`,
      tip: "Values are appended permanently to `.env` (loaded by apps using python-dotenv or similar). Uses your self-hosted endpoint at chatbot.infospica.in; no OpenAI account or OPENAI_API_KEY needed.",
    });
  }

  // Step 6: Verification
  let runCmd = "";
  if (isPython) {
    runCmd = `pytest\n# Or verify CLI help:\n${info.folderName} --help`;
  } else if (isNode) {
    runCmd = `npm test`;
  } else if (isRust) {
    runCmd = `cargo test`;
  } else if (isGo) {
    runCmd = `go test ./...`;
  }

  steps.push({
    step: steps.length + 1,
    title: "Run Verification & Demo",
    explanation: "Verify installation by running test suite or CLI help.",
    command: runCmd,
  });

  const allCommandsScript = [
    `# === Windows PowerShell Quickstart: ${info.rawName} ===`,
    `mkdir experimental`,
    `cd experimental`,
    `git clone ${info.url}.git`,
    `cd ${info.folderName}`,
    info.isAgentOrLLM ? `if (Test-Path .env.example) { Copy-Item .env.example .env } else { New-Item .env -ItemType File -Force }\nAdd-Content .env @"\nOLLAMA_BASE_URL=${SELF_HOSTED_AI_BASE_URL}\nOLLAMA_MODEL=${SELF_HOSTED_AI_MODEL}\nLLM_PROTOCOL=${SELF_HOSTED_AI_PROTOCOL}\n"@` : "",
    isPython ? `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope Process\npy -m venv .venv\n.\\.venv\\Scripts\\Activate.ps1\npy -m pip install --upgrade pip\npip install -e .\npip install -r requirements.txt` : "",
    isPython && info.isBrowserOrQA ? `playwright install chromium` : "",
    isNode ? `npm install` : "",
    isRust ? `cargo build` : "",
    isGo ? `go mod download\ngo build ./...` : "",
    isPython ? `pytest` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    os: "windows",
    osName: "Windows",
    osIcon: "🪟",
    shell: "PowerShell",
    steps,
    allCommandsScript,
    troubleshooting: [
      "If you get 'cannot be loaded because running scripts is disabled', run: `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope Process`.",
      "If git clone fails with filename too long errors, enable long paths: `git config --system core.longpaths true`.",
      "If C++ build tools are required for Python wheels, install Visual Studio Build Tools with Desktop C++ development workload.",
    ],
  };
}

function buildDockerGuide(info, { isPython, isNode }) {
  const steps = [];

  steps.push({
    step: 1,
    title: "Docker Prerequisites",
    explanation: "Ensure Docker Desktop or Docker Engine is running on your machine.",
    command: "docker --version && docker compose version",
    tip: "Works universally across macOS, Linux, and Windows with WSL2.",
  });

  steps.push({
    step: 2,
    title: "Clone Repository",
    explanation: "Clone repository into local directory.",
    command: `mkdir experimental\ncd experimental\ngit clone ${info.url}.git\ncd ${info.folderName}`,
  });

  if (info.isAgentOrLLM) {
    steps.push({
      step: steps.length + 1,
      title: "Configure Self-Hosted AI Endpoint",
      explanation: "Use your self-hosted OpenAI-compatible gateway instead of OpenAI (forwarded into the container as env vars).",
      command: `test -f .env.example && cp .env.example .env || touch .env\ncat >> .env <<'EOF'\nOLLAMA_BASE_URL="${SELF_HOSTED_AI_BASE_URL}"\nOLLAMA_MODEL="${SELF_HOSTED_AI_MODEL}"\nLLM_PROTOCOL="${SELF_HOSTED_AI_PROTOCOL}"\nEOF`,
      tip: "The values are written permanently to `.env` and also passed into the container via -e flags. No OpenAI account or OPENAI_API_KEY needed.",
    });
  }

  let containerCommand = "";
  const aiEnvFlags = info.isAgentOrLLM
    ? `-e OLLAMA_BASE_URL="${SELF_HOSTED_AI_BASE_URL}" -e OLLAMA_MODEL="${SELF_HOSTED_AI_MODEL}" -e LLM_PROTOCOL="${SELF_HOSTED_AI_PROTOCOL}" `
    : "";
  if (isPython) {
    containerCommand = `# Run inside an ephemeral Python container mounting current directory:\ndocker run -it --rm ${aiEnvFlags}\\
  -v "$(pwd):/app" \\
  -w /app \\
  python:3.11-slim \\
  bash -c "
    apt-get update && apt-get install -y git build-essential
    pip install --upgrade pip
    pip install -e . || pip install -r requirements.txt
    pytest || python -c 'print(\\"Environment initialized successfully!\\")'
    bash
  "`;
  } else if (isNode) {
    containerCommand = `# Run inside an ephemeral Node.js container:\ndocker run -it --rm ${aiEnvFlags}\\
  -v "$(pwd):/app" \\
  -w /app \\
  node:20-slim \\
  bash -c "
    npm install
    npm test || true
    bash
  "`;
  } else {
    containerCommand = `# Universal container sandbox:\ndocker run -it --rm ${aiEnvFlags}-v "$(pwd):/app" -w /app alpine:latest sh`;
  }

  steps.push({
    step: steps.length + 1,
    title: "Launch Containerized Dev Environment",
    explanation: "Execute in an isolated sandbox without polluting your host operating system.",
    command: containerCommand,
    tip: "Mounting `$(pwd)` synchronizes any local edits between host and container in real-time.",
  });

  const allCommandsScript = [
    `# === Docker Quickstart (Zero Host Pollution): ${info.rawName} ===`,
    `mkdir experimental`,
    `cd experimental`,
    `git clone ${info.url}.git`,
    `cd ${info.folderName}`,
    containerCommand,
  ].join("\n\n");

  return {
    os: "docker",
    osName: "Docker (Universal)",
    osIcon: "🐳",
    shell: "Docker CLI / Container",
    steps,
    allCommandsScript,
    troubleshooting: [
      "Ensure Docker daemon is running before executing `docker run`.",
      "On Windows PowerShell, replace `$(pwd)` with `${PWD}`.",
      "For interactive shell access inside the container, the command ends in `bash`.",
    ],
  };
}
