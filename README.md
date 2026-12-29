# Xfilter

A Chrome extension that collapses low-value posts and replies on X to a single line, so your attention goes to posts you can learn something from.

It doesn't try to prove that something was written by AI. It looks for signs that a post probably isn't worth your time, always shows the reason, and opens the post again with one click.

| Before | After |
|---|---|
| <img src="docs/before.png" width="400" alt="A feed with six full posts"> | <img src="docs/after.png" width="400" alt="The same feed with three low-value posts collapsed to one line each"> |

*The real extension on a demo page. All accounts and posts are made up.*

## What gets collapsed

| Reason shown | Rule |
|---|---|
| follows N / followed by N | Verified, 1,000+ followers, and following 0.7 to 1.4 times as many accounts as follow it |
| replies to almost everyone | The poster answered 80%+ of at least 5 commenters in a thread you opened |
| short, no specifics | Feed post under 80 characters with no numbers |
| short reply | Reply under 30 characters |
| same story as @account | Closely matches a post you saw in the last 14 days, unless the new source is 10x bigger |

Accounts you follow, the Following tab and lists are left alone, unless you mark or hide an account yourself.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Refresh X.

## Use

- **Click a grey line** to open or close the post.
- **Robot icon** under a post: mark the account as a bot and collapse it.
- **Never hide** (point at a grey line): always show that account.
- **Alt+click** a post: always hide its author.
- **Popup:** switch feed or reply collapsing on and off, pause recording, and export your data.

| Click a line to open it | Replies | Popup |
|---|---|---|
| <img src="docs/open.png" width="300" alt="A collapsed post opened, with Mark bot and Never hide on its line"> | <img src="docs/replies.png" width="300" alt="A comment section with two low-value replies collapsed"> | <img src="docs/popup.png" width="180" alt="The popup with switches, counts and export buttons"> |

## Privacy

The extension records the posts you scroll past on the home feed and on post pages, so the rules can be tested and improved. This stays in Chrome's local storage on your computer. The extension makes no network requests. Direct messages and protected accounts are not recorded. You can pause recording, export or delete the recorded posts from the popup.

Exports contain other people's posts, so think before sharing them.

## Limits

- The rules are early. They were tuned on one person's feed: 477 posts and 371 replies in Chinese and English, from one afternoon. They will hide some good posts.
- A collapsed or marked account is not proven to be a bot.
- It can't match the same story across languages, or spot long posts that say nothing.
- It reads X's internal page data, so a change by X can break it.

## Development

```sh
npm install
npx playwright install chromium
npm test
```

The tests load the extension in Chromium against a fake X page and never contact the real site. Set `CHROMIUM_PATH` to use a Chromium you already have.

`node test/screenshots.mjs` remakes the images in `docs`.

## License

[GPL-3.0](LICENSE)
