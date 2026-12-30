# NOCA Agent Setup

**Cross-platform installation, configuration, restart recovery and task operations for NVIDIA NOCA using local AI coding agents.**

NOCA Agent Setup is an independent automation runbook for [NVIDIA Open Computer Agent (NOCA)](https://github.com/NVIDIA/NOCA). Give the included [agent.md](./agent.md) to a trusted local coding agent with terminal access. It identifies your platform, checks whether NOCA is already installed, guides installation and credential input, and verifies each stage before continuing.

No source checkout is required to install the published CLI. Choose an existing source directory, a new clone destination, or CLI-only installation. This repository does not distribute NVIDIA's model weights, agent images or CLI binaries and is not an official NVIDIA project.

## Features

- Platform detection and distinct install/recovery workflows for macOS, native Linux and Windows through WSL2.
- Existing source and CLI detection, user-selected clone path and optional CLI-only setup.
- Platform-specific Docker, OpenShell, Cosign, virtual machine and credential prerequisites.
- NVIDIA-hosted model routing and secure interactive API key entry.
- Release-compatibility checks before provisioning a desktop or linking a native agent.
- Guided desktop, sandbox, task execution, diagnostics and restart recovery.
- Preservation of working installations, existing data, task history and task approval controls.

## Platforms

| Operator environment | Container engine and credentials | Documented target workflow |
|---|---|---|
| Apple Silicon macOS (arm64) | Colima/Docker; macOS defaults | Multipass Ubuntu 24.04/Xfce |
| Native Linux (amd64/arm64) | Linux Docker Engine; Secret Service or supported systemd backend | Multipass Ubuntu 24.04/Xfce, subject to release compatibility |
| Windows (WSL2, Ubuntu) | Linux Docker Engine in WSL or compatible Docker Desktop integration; Linux protected credential backend | Existing authorized SSH-accessible Ubuntu X11 desktop (BYOVM), subject to release compatibility |

The NOCA operator on Windows runs inside WSL2, not natively in PowerShell. The WSL2 workflow does not install a Multipass target inside WSL. Intel macOS does not have a matching managed OpenShell runtime in the pinned release.

The pinned NOCA v0.0.1 [platform requirements](https://github.com/NVIDIA/NOCA/blob/v0.0.1/hosted_docs/docs/quickstart/requirements.mdx) document a protected Linux credential-store restriction affecting managed Linux target deployment and native agent linking, including Linux operators in WSL2. The runbook checks this requirement before target provisioning and linking, preserves the protected store, and requires an explicitly approved compatible release to proceed past that boundary. It does not bypass security controls.

## Requirements

- A supported operator environment above, with a normal user account and appropriate local terminal access.
- A local coding agent, such as Codex, Claude Code, or GitHub Copilot in Agent mode.
- VS Code or another compatible working environment; on Windows, open the workspace in WSL2 for Bash-based NOCA operations.
- Internet access for official software packages, release assets, images and inference.
- Sufficient disk space, memory, and (for Multipass) virtualization support.
- NVIDIA API account/key and compatible planning and vision models.
- For the WSL2 BYOVM workflow, an authorized, separately accessible Ubuntu X11 desktop and its SSH login.

Administrator prompts, OS feature installation, account login, credentials and consequential task approvals may need the user's participation.

## Quick start

1. Download [agent.md](./agent.md) from this repository into any local working folder, or clone **this companion repository**.
2. Open that folder in VS Code. On Windows use your Ubuntu WSL2 terminal/remote workspace after WSL is installed.
3. Start your trusted coding agent with local terminal permissions.
4. Send this prompt:

```text
Read agent.md and install NVIDIA NOCA on this computer.
Detect the operator OS and CPU architecture, then select the correct workflow.
Reuse existing installations and resources.
Ask for source paths, secure credential input or approvals only when necessary.
Execute and verify each supported step, and report the exact status of each layer.
```

5. When asked about source code, choose an existing clone/download path, a new clone destination, or CLI-only installation without source.
6. Generate an API key at [build.nvidia.com](https://build.nvidia.com/) and provide it via private terminal input when prompted. Do not paste the key into chat, GitHub or instructions.

The runbook directs the coding agent to inspect the engine, credential requirements, gateway, router, target and sandbox. Where the selected release supports deployment, complete the link and probe, then run a read-only smoke task. The router probe alone does not exercise upstream inference or tool calling.

## Architecture

```mermaid
flowchart TD
    A["Local coding agent"] --> B["NOCA operator CLI"]
    B --> C["OpenShell gateway"]
    B --> D["NVIDIA model router"]
    B --> E["Authorized desktop target"]
    C --> F["Isolated NOCA agent sandbox"]
    F --> D
    D --> G["NVIDIA-hosted LLM"]
    F --> E
```

The operator runs on macOS, native Linux or Ubuntu WSL2. The NOCA sandbox calls inference through the router and controls the separate authorized desktop through target controllers. Deployment and linking depend on release and target compatibility; the workflow does not automatically grant NOCA control over the host OS.

## Restore NOCA after a system restart

Open your local coding agent again (in the same user account and WSL distribution if applicable). Ask:

```text
Read agent.md and restore my existing NOCA environment after reboot.
Detect my platform, reuse my saved configuration, and start only the necessary services.
Do not reinstall software, recreate resources or delete data. Verify every layer.
```

The agent follows the platform's engine and credential checks, restores the existing gateway and router, privately requests the API key if needed, checks the release compatibility of target/link operations, and verifies the existing target, sandbox and pending task state. For a WSL2 external desktop, the target must remain reachable and its X11 session available.

## Run a task

After target services, sandbox link and router probe are healthy, try:

```text
Read agent.md and run a NOCA task: take a screenshot of the authorized desktop
and describe what is visible. Do not change files or applications.
Monitor the task and show me the result when it completes.
```

Other examples:
- "Read agent.md and diagnose why the gateway is failing."
- "Read agent.md and inspect an interrupted NOCA task without repeating any uncertain actions."
- "Read agent.md and gracefully shut down NOCA without destroying my resources."

## Repository contents

- [agent.md](./agent.md) — platform-aware agent installation, operations and recovery instructions.
- README.md — overview, quickstart and contribution guide.
- Optional installation and operations document — expanded manual procedures and restart guidance.

## Version and validation

| Component | Target configuration |
|---|---|
| NOCA CLI | v0.0.1 (choose a different compatible release only with owner approval) |
| OpenShell | v0.1.4 for NOCA v0.0.1 |
| Managed desktop where supported | Ubuntu 24.04/Xfce |
| WSL2 target where supported | Existing Ubuntu X11 desktop via SSH |
| Model provider | NVIDIA-hosted API |
| Initial model | `nvidia/nemotron-3.5-super-vl-120b-a12b` |

The project follows NVIDIA’s release-specific operator instructions. The original Mac mini setup verified CLI installation, gateway connection, API model listing, running model routes, and a ready linked sandbox. Check actual platform, release, network and model health at each stage; account access, API quotas and charges may vary. Use a compatible signed controller package and image for the selected release.

## Security and responsible use

- Run NOCA with the ordinary operator account; use administrator/sudo only for authorized system prerequisites.
- Keep the gateway, router, Docker socket and desktop dashboard private. Restrict target controller reachability to the intended operator/sandbox; do not expose them publicly.
- Keep signed image verification and task approvals enabled. Never disable credential protection or delete existing stores to force a setup.
- Use private input for API keys and SSH passwords. Do not record secrets in source, chat, command arguments, logs or issues.
- Verify actual task results and inspect uncertain side effects before retrying or approving actions.
- Preserve existing configurations, VM data and task history. Treat NOCA as experimental software and review actions before using it with sensitive data.

## Contributing

Meaningful contributions are welcome:

- Reproducible platform-specific installation and restart reports.
- Compatibility checks for new upstream releases and controller packages.
- Improvements to WSL2, Linux and macOS dependency detection and recovery.
- Practical troubleshooting, documentation fixes and safety-preserving enhancements.

Include your OS/distribution, architecture, NOCA version, reproducible steps and redacted errors. Never share credentials, private screenshots or tokens in an issue or pull request.

## Upstream resources

- [NVIDIA NOCA](https://github.com/NVIDIA/NOCA)
- [NOCA v0.0.1 release](https://github.com/NVIDIA/NOCA/releases/tag/v0.0.1)
- [NOCA quickstart](https://github.com/NVIDIA/NOCA/blob/v0.0.1/hosted_docs/docs/quickstart/index.mdx)
- [NVIDIA OpenShell](https://github.com/NVIDIA/OpenShell)
- [Microsoft WSL installation](https://learn.microsoft.com/windows/wsl/install)
- [Docker Engine installation](https://docs.docker.com/engine/install/)
- [NVIDIA API catalog](https://build.nvidia.com/)

NVIDIA NOCA and its dependencies retain their upstream licenses and notices. This independent companion runbook is not affiliated with or endorsed by NVIDIA.
