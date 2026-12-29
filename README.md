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
| red card: N yellow in M posts | You gave the account enough yellow cards (see below) |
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
- **Robot icon** under a post: mark the account as a bot. Everything from it is collapsed.
- **Yellow and green cards** under a post: see below.
- **Never hide** (point at a grey line): always show that account, whatever the rules say.
- **Alt+click** a post: always hide its author, without calling it a bot.
- **Popup:** switch feed or reply collapsing on and off, see how many accounts are in each list, pause recording, and export your data.

An account is in one list at a time, and your own choices beat the automatic rules. Nothing is blocked or reported on X.

## Yellow and green cards

For when you don't want to call an account a bot, but the post wasted your time, or was good.

- **Yellow card:** collapses this one post, and counts against the account.
- **Green card:** a good post. Counts in the account's favour.

<img src="docs/cards.png" width="460" alt="A feed with a green card on the first post, and the second post collapsed by a yellow card">

*The first post has a green card. The second was collapsed by a yellow card, with Take back card on its line.*

They add up:

- **Red card:** after 3 yellows, everything from the account is collapsed. Each green cancels two yellows, and at least a third of the posts you saw from it must be yellow, so someone who posts a lot isn't hidden for a few bad ones. Yellows run out after 60 days.
- **Trusted:** with 3 more greens than yellows, the account is never hidden by the rules or an imported list.

To take back a card, click it again, or point at the grey line and click **Take back card**. A red card never collapses accounts you follow, and your own Bots, Hidden and Never hide choices come first. Cards are your taste, so they are never in a shared list. These numbers are a first guess.

The **Cards** list shows where each account stands:

<img src="docs/cards-list.png" width="700" alt="The Cards list: one account with a red card, one trusted, and two still undecided">

## Review accounts

Click **Review accounts** in the popup, or any of the counts, to open the full list.

<img src="docs/review.png" width="700" alt="The review page: twelve marked accounts with their posts, three of them selected">

Each account shows the post you marked and its stats. You can search, sort, show only imported accounts, and select many at once (Shift+click selects a range) to move or remove them together. The last action can be undone.

**Export for analysis** on that page saves one line per account: its list, the post you chose it from, the rule that applied at the time, and everything recorded from it. It includes what you saw and when, so don't share it.

## Share lists

Open the popup and click **Share or import a list**.

### Share yours

Click **Download list** and send the file to anyone. It holds account names and X's permanent account IDs, and nothing about what you saw. Accounts you hid with Alt+click are left out, because that's taste, not a claim that they're bots.

<img src="docs/share-1-download.png" width="460" alt="The share section: 6 blocked, 2 not bots, and a Download list button">

### Import someone else's

**1. Drop their file anywhere on the page**, or click **Choose file**. You see what it would add before anything changes. If it disagrees with your list, keep yours, use the file's, or decide one by one.

<img src="docs/share-2-import.png" width="460" alt="After dropping a file: 49 accounts to add, 3 set differently, with buttons Keep mine, Use the file's, Decide one by one and Cancel">

**2. If you chose to decide one by one**, pick a side for each account, then click **Import**. Yours is selected to start with.

<img src="docs/share-3-decide.png" width="460" alt="Three accounts, each with a choice between my setting and the file's">

**3. Changed your mind?** Click **Undo** before you leave the page.

<img src="docs/share-4-done.png" width="460" alt="The result: 49 accounts added, 1 changed to match the file, and an Undo button">

### The file

```json
{
  "format": "xfilter-list",
  "version": 1,
  "exported": "2026-12-29",
  "blocked": [{ "id": "1234567890", "handle": "example_account" }],
  "not_bots": [{ "id": "9876543210", "handle": "another_example" }]
}
```

- `blocked` is your Bots list, and `not_bots` is your Never hide list.
- `handle` is the @name, which people can change. `id` is X's permanent number for the account.
- Accounts are matched by `id`, so a renamed account stays on the list, and someone new who takes the old name isn't affected.
- `id` is `null` if Xfilter hasn't read it yet, for example when you added the account by name. Those accounts are matched by @name. The number is filled in the next time one of their posts loads in your home feed or on a post page.

An imported list never hides an account you follow, and one click on **Never hide** overrules it.

A shared list names real people, and it will sometimes be wrong. Only list accounts you're confident about, and take someone off if they ask and you agree.

| Click a line to open it | Replies | Popup |
|---|---|---|
| <img src="docs/open.png" width="300" alt="A collapsed post opened, with Mark bot and Never hide on its line"> | <img src="docs/replies.png" width="300" alt="A comment section with two low-value replies collapsed"> | <img src="docs/popup.png" width="180" alt="The popup with switches, counts and export buttons"> |

## Privacy

The extension records the posts you scroll past on the home feed and on post pages, so the rules can be tested and improved. It also saves the cards you give, and the permanent account IDs of accounts on your lists. All of this stays in Chrome's local storage on your computer. The extension makes no network requests. Direct messages and protected accounts are not recorded. You can pause recording, export or delete the recorded posts from the popup.

Exports of recorded posts and **Export for analysis** contain other people's posts and your viewing history, so keep them to yourself.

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

The background script (`extension/background.js`) is the only part that changes account lists.

The tests load the extension in Chromium against a fake X page and never contact the real site. Set `CHROMIUM_PATH` to use a Chromium you already have.

`node test/screenshots.mjs` remakes the images in `docs`.

## License

[GPL-3.0](LICENSE)
