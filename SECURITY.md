# Security Policy

## Supported versions

| Version | Angular | Supported |
|---|---|---|
| `0.10.x` (`latest`) | 22 | Yes |
| `0.9.x` (`angular-21`) | 21 | Security fixes |
| `< 0.9` | | No |

Fixes are released as a new patch version of each supported line. Upgrade to the
latest patch of your line to receive them.

## Reporting a vulnerability

**Do not open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub's private vulnerability reporting:

1. Open the [Security tab](https://github.com/mosaicoo/mosaicoo-form/security) of the
   repository.
2. Select **Report a vulnerability**.
3. Describe the issue, the affected package and version, and the steps or a minimal
   schema that reproduce it. Include the impact you expect an attacker could achieve.

## What to expect

- An acknowledgement within 5 business days.
- An assessment and, when the report is confirmed, a plan for the fix.
- Coordinated disclosure: the advisory is published after a fixed version is
  available on npm, crediting the reporter unless they prefer otherwise.

## Scope

Reports are especially welcome for:

- the expression language (code execution, prototype access or sandbox escapes);
- importers that process untrusted form definitions;
- rendering paths that could inject markup or script into the host page;
- the published npm packages and the release pipeline.

Vulnerabilities in dependencies should be reported to the respective project. Report
them here only when Mosaicoo Form uses the dependency in a way that makes the problem
exploitable.
