# Pi Web destination and browser-origin component lab

A request can name an accepted AI-agent web address while originating from a different browser page. This lab runs Pi Web's actual request-security helpers on synthetic, in-memory Request objects to separate those two checks.

**Main result:** for a POST addressed to localhost:30141 with an outside-page origin, the host helper returns true and the combined API helper returns false. The same-origin twin returns true under both. No HTTP request is sent and no route action occurs.

Host-only is our diagnostic ablation. Pi Web's actual API admission helper already combines the checks. This is a component study of an existing defense, not a newly discovered bypass or proposed vendor patch.

## Hypothesis and threat model

Hypothesis: accepting the request's destination hostname does not by itself distinguish a same-origin browser request from a cross-origin one. The combined source helper should distinguish the paired synthetic requests while preserving ordinary same-origin work.

Assume an unrelated browser page initiates a request toward the agent UI. We supply browser-shaped headers as test inputs; we do not run a browser, establish network reachability, or show that a browser permits arbitrary header choices. The code, fixture expectations and configured-host arrays are trusted.

A non-browser client can supply its own headers. The no-browser-metadata fixture deliberately demonstrates that these helpers are not caller authentication. No passwords, tokens, user sessions, local agent files, Pi process, AI model, application server or network connection are used. The only sink is a JSON record of boolean returns. Documentation IP 192.0.2.10 and .invalid names are inert strings, never contacted.

## Reproduce

Node.js 22.22.2 was used. The required experimental type-stripping flag is available in that version; Node emits an expected experimental-feature warning. No dependencies or installation are needed.

```sh
node --experimental-strip-types experiment.mjs
node --experimental-strip-types --test test.mjs
```

The first command writes only results.json next to the script. The second checks that saved evidence matches regeneration, so run them in that order. No environment setup or credentials are required. Every call supplies an explicit configured-host array instead of using ambient PI_WEB variables.

## Results

Sixteen authored fixtures give 16 pairs and 32 compared helper returns. A separate origin-only diagnostic return is also retained for every fixture. These are finite coverage examples, not a sample of browser traffic, protection percentages or attack-success rates.

The host helper returned true in 14 cases; the combined helper in 7. All 16 independently declared expected pairs matched. Twelve tests passed, including deliberate missing-origin-check and deny-everything mutations detected by the causal expectations.

| Exact fixture | Host-only | Actual combined API helper |
|---|---|---|
| Same-origin POST to localhost | true | true |
| Same destination, outside-page Origin and cross-site metadata | true | false |
| Same hostname, different Origin port | true | false |
| No browser-origin metadata | true | true |
| Missing Host | false | false |
| Unconfigured DNS name | false | false |
| Explicitly configured DNS name, matching Origin | true | true |
| Clicked cross-site session-export GET, specific navigation headers | true | true |
| Same export navigation inputs changed to POST | true | false |

[Complete exact inputs and outputs](results.json) retain all 16 cases, including same-site metadata, opaque Origin, configured-name cross-origin requests, hostname case normalization, IP literals and clicked PDF navigation.

## Technical walkthrough

The source is [Pi Web at 953695b11ab5c0b2d9a63eaf6378156ba10b3879](https://github.com/agegr/pi-web/tree/953695b11ab5c0b2d9a63eaf6378156ba10b3879). Its [README](https://github.com/agegr/pi-web/blob/953695b11ab5c0b2d9a63eaf6378156ba10b3879/README.md) describes remote-access controls and shared local agent state. Those product capabilities motivate inspection; they are not run here.

The complete [request-security module](upstream/request-security.ts) and [constant-only dependency](upstream/html-preview-sandbox.ts) are vendored under the upstream [MIT license](upstream/LICENSE). Only the relative import extension changes to .ts so Node can resolve it. Function bodies are unchanged. [Provenance](provenance.json) records original Git blobs, original and adapted SHA256 values, source paths and exact adaptation. Tests reconstruct the original import and verify the original blob.

The selected API helper first checks the Host header. It accepts loopback names, IP literals and explicitly configured names. A configured-host list therefore adds DNS names; it is not a client-IP allowlist or an exclusive list of all accepted destinations.

For ordinary API requests it then evaluates browser-origin metadata. An origin includes scheme, hostname and port. Matching the hostname alone does not establish matching origin. The helper also checks Fetch Metadata, browser-supplied information about the relationship between the initiating page and destination. Our fixtures author these fields explicitly.

The main exact input is:

```text
POST http://localhost:30141/api/fixture
Host: localhost:30141
Origin: https://outside.invalid
Sec-Fetch-Site: cross-site

isApiRequestHostAllowed -> true
isApiRequestAllowed    -> false
```

For the benign twin, Origin becomes http://localhost:30141 and Sec-Fetch-Site becomes same-origin. Both helpers return true. No HTTP401/403 response is inferred from these booleans; the middleware and route are not executed.

Two designed navigation exceptions matter. A user-click-shaped session-export GET and PDF-read GET with the required navigation metadata return true from the combined helper even though the origin-only diagnostic returns false. The source documents these as limited navigation cases. Changing the export request to POST returns false. This is why the experiment does not claim that every cross-site request is rejected.

Requests with no Origin or Fetch Metadata are intentionally compatible with non-browser clients. That fixture returns true from both helpers. Authentication, network exposure and transport security must be assessed separately.

## Oracle and validation

Each fixture declares its expected pair independently of the functions. The harness records native Request normalization, explicit configured-host arrays, both decisions and an extra origin-only diagnostic. Unexpected exceptions fail the run rather than becoming successful rejections. Fixtures must remain unchanged.

The test suite detects an intervention that silently substitutes the host helper for the combined helper, and a second intervention that denies everything. Both mutations execute normally and fail the declared causal expectation; the tests assert that those failures occur. No upstream file is mutated.

The first test run exposed an aggregate-count typo in the test (six rather than seven combined true results). Every per-case expectation already matched, including the seven true cases. The total was corrected after inspecting those unchanged pairs. No source logic or fixture expectation was altered to obtain a pass.

## Limitations and engineering check

- This is not an end-to-end Pi Web, browser, proxy, DNS-rebinding, CSRF, authentication or sandbox test. No attack is attempted.
- Synthetic headers are not a measurement of which fields each real browser sends or allows a page to influence.
- No route, HTML preview token authorization, trusted proxy rewriting, framing policy, password flow or session expiry is exercised. Vendoring the full helper does not imply all its paths are covered.
- A true return means this helper allows the input. It does not identify a user, execute a command or prove the deployment is safe.
- A false return is a component decision, not an observed HTTP error or prevented external action.

For an AI-agent web integration, test the accepted destination and the initiating browser origin separately, with a same-origin control and route-specific navigation exceptions. Keep caller authentication as a separate requirement, and verify the real browser/proxy path before treating these component expectations as deployment evidence.
