# n8n AI video workflows for HappyWan and Seedance 2.5

Estimate the cost of a batch before you generate a single frame. Then turn a text prompt into an MP4 link with **HappyWan (Wan 4.0)** or **Seedance 2.5** using built-in n8n nodes.

**[Open the cost calculator](https://video-token.cc/tools/ai-video-api-cost-calculator?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=readme)** · [Download the workflows](https://github.com/yubanmayi/n8n-ai-video-workflows/archive/refs/heads/main.zip) · [API docs](https://video-token.cc/docs?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=docs)

| Workflow JSON | What you get | Cost to run |
| --- | --- | --- |
| [01 · Compare costs](n8n/01-compare-costs.json) | A table of live rates and batch totals, sorted by price | **Free, no API key** |
| [02 · HappyWan](n8n/02-happywan-text-to-video.json) | One clip via the DashScope-compatible endpoint | Paid VideoToken API call |
| [03 · Seedance 2.5](n8n/03-seedance-2-5-text-to-video.json) | One clip via the per-second video endpoint | Paid VideoToken API call |

![Estimated cost of 100 five-second 720p clips without a reference video on December 13, 2026. Wan 3.0 $22.50, HappyWan $25.00, Seedance 2.5 Flash $37.80, Seedance 2.5 $57.78.](assets/costs.svg)

These examples use [VideoToken](https://video-token.cc/?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=provider). The MIT license covers the workflow code. Video generation uses a paid service. The chart is a dated estimate for one take per clip. Run workflow 01 for current prices.

## Compare prices without an account

1. Download and unzip the repository. In a new n8n workflow, choose **Import from File** and select `n8n/01-compare-costs.json`.
2. In **Settings**, choose a clip count, 4–30 seconds per clip and a resolution of 480p, 720p or 1080p.
3. Run the workflow and open **Compare prices** in table view. It makes one request to the [public pricing API](https://video-token.cc/api/pricing). Your batch settings stay in n8n.

### Prefer the terminal?

Run from the unzipped directory with Node.js 20+ and no npm packages. The arguments are clip count, seconds per clip and resolution.

```sh
node compare.mjs 100 5 720p
node compare.mjs 10 8 1080p
```

The comparison includes only available per-second USD rates for text-to-video. It skips unsupported resolutions and token billing. It multiplies the unrounded rate by the total seconds and rounds once. For example, 500 seconds at $0.11555 per second gives $57.78. Extra takes, reference footage and provider rounding can change your bill.

## Generate one clip

**Running either generation workflow can spend credits.** Both start manually. Neither exposes a webhook or runs on a schedule.

1. Check the [HappyWan](https://video-token.cc/models/happywan?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=happywan) or [Seedance 2.5](https://video-token.cc/models/seedance-2-5?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=seedance) rate and [create a VideoToken key](https://video-token.cc/keys?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=key).
2. Import **02** or **03** into its own blank workflow. In **Submit**, select a **Header Auth** credential. Set its header name to `Authorization` and its value to `Bearer YOUR_API_KEY`, replacing the placeholder. Select the same credential in **Poll**. Keep the key out of the JSON, screenshots and issue reports.
3. Edit the prompt in **Settings**. Both templates default to 5 seconds, 720p and 16:9. A simple first test is to keep the same prompt and change only the model by running the other template separately.
4. Execute once. Open **Video URL** for `task_id`, `status` and `video_url`. You can map the URL to a downstream storage node.

| Template | Submit once | Poll every 10 seconds |
| --- | --- | --- |
| [HappyWan docs](https://video-token.cc/docs/video/happywan) | `POST /api/v1/services/aigc/video-generation/video-synthesis` | `GET /api/v1/tasks/{task_id}` |
| [Seedance docs](https://video-token.cc/docs/video/seedance) | `POST /v1/videos/generations` | `GET /v1/tasks/{task_id}` |

**If a run stops**, inspect the **Submit** output before starting another execution. Each new execution has a new idempotency key and can create a new charge. Polling stops after 90 checks. A timeout does not cancel the remote job. Reuse its task ID to check status. For authentication errors, verify that both HTTP nodes use the same credential.

## Development

```sh
node build.mjs
node --test test.mjs
```

Edit `build.mjs` or `compare.mjs` and rebuild the JSON. Tests use sample responses for both APIs and check pricing math, graph connections, request bodies and polling outcomes. They do not run an n8n instance or submit paid jobs.

[Import guide](https://docs.n8n.io/workflows/export-import/) · [n8n Header Auth](https://docs.n8n.io/integrations/builtin/credentials/httprequest/) · [MIT license](LICENSE)
