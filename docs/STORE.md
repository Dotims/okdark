# Chrome Web Store: what to enter, step by step

The texts for the store (M9, task 5). The owner submits, nobody else. Section 1 is the way through
the dashboard. Sections 2 to 6 hold the texts, each in a box that can be copied. Section 7 is about
the pictures, section 8 about what only he can decide, and section 9 says what each sentence rests
on.

What this page says about data and requests is [ARCHITECTURE.md](ARCHITECTURE.md), sections 4 to 8,
in plain words, checked against the code of `f3b680a`. Whoever changes the one changes the other.
What it says about the store comes from <https://developer.chrome.com/docs/webstore/>, read on
29.12.2026.

## 1. Step by step

1. **Decide** what section 8 lists. Nothing can be sent in without point 1.
2. **Make the account** in the developer dashboard of the store. It needs a Google account with
   2-Step Verification, the developer agreement, and a fee that is paid once. The docs do not say how
   much. They suggest an account that is used for nothing else, because its e-mail address cannot be
   changed later. The publisher name and the contact address are shown to everybody.
3. **Make the package.** Set the version in `package.json` (M9, task 6), then `pnpm release`. It
   makes the zip, looks at what is in it, tries it in a new browser and says where it lies:
   `.output/okdark-<version>-chrome.zip`.
4. **Upload it:** "Add new item", "Choose file", the zip, "Upload".
5. **Tab "Store Listing":** the fields of section 2 and the pictures of section 7.
6. **Tab "Privacy":** the single purpose (section 3), a reason for each permission and the answer
   about remote code (section 4), the boxes about data (section 5), and the address of the page that
   has the text of section 6.
7. **Tab "Distribution":** free, all regions. "Unlisted" is good for a first try: only who has the
   address can install it. "Public" puts it into the store.
8. **Tab "Test instructions":** the line in section 2.
9. **"Submit for Review".** Most reviews take a few days, some a few weeks. Access to all websites
   and much code make them longer, and okdark has both. The dialog has a box for publishing right
   after the review. With the box empty there are 30 days to do it by hand.

A new version later: a higher number in `package.json`, `pnpm release`, and the new zip in the tab
"Package". When it handles data in another way, sections 5 and 6 come first.

## 2. Store listing

| Field             | What to enter                                                                    |
| ----------------- | -------------------------------------------------------------------------------- |
| Name              | okdark. It comes from the manifest, at most 75 characters                        |
| Summary           | comes from the manifest too, at most 132 characters. See below                   |
| Description       | the box below                                                                    |
| Category          | Accessibility. The docs of the store name dark mode tools as an example for it   |
| Language          | English                                                                          |
| Homepage, support | `https://github.com/Dotims/okdark` and `https://github.com/Dotims/okdark/issues` |
| Video             | none                                                                             |

**The summary** is `description` in `wxt.config.ts`. Today that is "Dark mode for every website.
Small, fast, and it never touches the page." The numbers of today do not carry "small, fast"
(STATUS.md, "Bench"). This one says what okdark does, in 126 characters:

```
Dark mode for every website. Each colour is changed for what it is used for, and pages that are dark already stay as they are.
```

**The description.** One paragraph is one line here, so that it can be copied:

```
okdark shows light websites in dark colours. It reads the style sheets of a page and puts one of its own beside each of them, with the same rules and changed colours. The page itself stays as it was written.

What it does
- Backgrounds, text, lines, forms and shadows are changed, each for what it is used for. A blue button stays blue.
- Logos, icons and charts in image files are changed too when they would be hard to see. Photos keep their colours. Where text of the page lies on a light photo, the photo gets darker.
- A page that is dark by itself is left alone, and so is a dark header on a light page.
- You switch it on or off for one site or everywhere, pick one of 4 looks, and set how black the ground gets.
- A second mode, Invert, is for pages where the first one does not work well.
- "check" in the popup counts the texts that are hard to read.
- Your settings can be saved to a file and read again.

What it does not do
- Films, maps, games and documents that a page draws by itself, point by point, stay as they are.
- Chrome lets no extension work on its own pages and in the Chrome Web Store.
- A page with very large style sheets takes longer on the first visit. The next visits are quicker.
- One extension of this kind is enough. Switch the other one off.

Your data
To change the colours okdark has to read the style sheets and the pictures of the pages that you open. On your computer it keeps your settings, a list of the sites that are dark by themselves, and the colours that it has worked out for each site, with the addresses of its style sheets and of some of its folders. Nothing is sent to us or to anybody else. There is no account, no advertising and no counting of what you do. Nothing is stored of the pages in a private window.
```

It keeps the rules of the store: it begins with what okdark does, the word people search for,
"dark", comes 4 times (more than 5 count as spam), and it names no site, no brand and no other
extension.

**The test instructions:**

```
No account is needed. Open any light website: it is dark. The popup has the switches for it.
```

## 3. Single purpose

```
okdark shows light websites in dark colours.
```

## 4. Why each permission

**`storage`**

```
Keeps the settings of the user: on or off, the list of sites, the look. Keeps the names of sites that are dark by themselves, so that they are left alone from the first moment. In memory only, until Chrome is closed: the state of each tab for the icon and the popup, and pictures with new colours.
```

**`scripting`**

```
Starts the 2 scripts of the package on the sites that are switched on: before a page shows anything, and in tabs that are open already when okdark is installed or a site is switched on. A page of a site that is switched off gets neither of them. Scripts that stand in the manifest cannot follow the list of the user.
```

**`declarativeContent`**

```
Shows the grey toolbar icon on the sites that are switched off. Chrome compares the address by itself, so okdark does not have to look at each page that is opened.
```

**Access to all sites (`<all_urls>`)**

```
Any website can be a light one, and a page has to be dark before it is shown. A click on the icon (activeTab) would come too late. On a page that is switched on okdark reads the style sheets and the pictures and adds style sheets of its own. The background part reads the style sheets and pictures that the page has loaded from other hosts, because a script in the page may not read them. It sends no cookies with that.
```

**Remote code:** the answer is no. When the form asks for a reason:

```
All code is in the package. What is loaded from the network are style sheets and pictures of the page. They are read as data, and no script is ever made from them.
```

`pnpm release` looks for code in the package that is loaded from somewhere else or made from text.

## 5. Data usage

The dashboard has 2 groups of boxes. The docs do not list them. So here is what is true for each
kind of data that the store names in its questions and answers on user data (question 4). What stays
on the computer counts too (question 3).

| Kind of data                                                          | Handled | Why                                                                                                                                                                   |
| --------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Website content and resources                                         | yes     | style sheets and pictures are read to change their colours                                                                                                            |
| Web browsing activity                                                 | yes     | names of sites, and addresses of their style sheets and of some folders are kept on the computer, for the settings and a quicker next visit. Nobody gets them         |
| Personally identifiable information                                   | no      |                                                                                                                                                                       |
| Financial and payment information, health information                 | no      |                                                                                                                                                                       |
| Authentication information                                            | no      | passwords and cookies are not read. One kind of request goes out as the page would send it, with its cookies (section 6), and okdark sees neither them nor the answer |
| Form data                                                             | no      | nothing that is typed is read                                                                                                                                         |
| Personal communications, user-generated content                       | no      | of the texts of a page okdark only looks where they are and which colours they have                                                                                   |
| Location, and a record of clicks and keys (if the form asks for them) | no      |                                                                                                                                                                       |

Question 9 asks for strong encryption of user data "at rest". okdark has none of its own: what it
keeps lies in the profile of Chrome, like the data of any other extension.

**What the owner certifies.** The policy is called "Limited Use". All of it holds, because nothing
leaves the computer: the data is not sold and given to nobody, it serves the single purpose and
nothing else, it is not used for advertising or to judge if somebody gets a credit, and no person
reads it.

## 6. Privacy policy

This text has to stand on a page with a public address. It begins below the line and ends with this
section. The issues that its last line names are open to everybody: the repository is public.

---

**Privacy policy of okdark**

okdark is an extension for Chrome that shows light websites in dark colours. It sends nothing about
you to us or to anybody else. It has no server, no account and no advertising, and it does not count
what you do.

**What it reads.** On the pages where it is switched on: the style sheets, the colours of the
elements, and the pictures. Of the texts it only looks where they are and which colours they have.
What they say is not kept and not sent.

**What it keeps, on your computer only**

| What                                                                                                                                                                                                                                                                                           | For how long                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your settings: on or off, the look, and the sites that you have switched off or given a mode of their own                                                                                                                                                                                      | until you change them, press "reset" on the options page, or remove okdark                                                                                                                                           |
| The names of sites that are dark by themselves, or were, each with a time, at most 500                                                                                                                                                                                                         | until you press "delete what is kept" on the options page, or remove okdark. Over 500 the oldest ones go                                                                                                             |
| If Chrome's own dark mode is on: yes or no                                                                                                                                                                                                                                                     | until okdark is removed                                                                                                                                                                                              |
| For each site: the addresses of its style sheets and the colours that were worked out for them. For styles that stand in a page itself: a number that is made from their text, and the address of the site. When such styles name a picture by a short address, the folder of the page as well | until you press "delete what is kept", or until okdark or Chrome is updated. At most 2 MB for a site and 64 MB in all: what was not used for the longest time goes first. Chrome can delete it when space gets short |
| In memory: pictures with new colours and their addresses, how many style sheets of each tab were changed, and which mode a site had before you switched it off with the shortcut                                                                                                               | until Chrome is closed                                                                                                                                                                                               |

**How to delete it.** One site: remove it from the list on the options page. All settings: "reset"
on the same page. What okdark has worked out about sites: "delete what is kept", on that page too. A
page that is still open can store its part once more. Everything: remove okdark from Chrome.

**Private windows.** Chrome runs okdark there only if you allow it. Nothing is stored of the pages
that you open in them. In memory are the numbers of an open tab, without its address, and the mode
of a site from before you switched it off with the shortcut. What you set there yourself is kept as
anywhere else: a site that you switch off stays in your list.

**What it loads.** Only files that the page uses already:

- Style sheets and pictures that a page loads from other hosts are loaded once more by okdark,
  without cookies and without saying for which page. A style sheet once for each page that you open,
  a picture once until Chrome is closed, or once for each page in a private window.
- When such a style sheet is found at another address, it is loaded from inside the page, also
  without cookies.
- Style sheets and pictures from the host of the page itself are read again from inside the page
  when they are needed, as the page would do it. Chrome takes them from its cache if it still has
  them.
- When it is not clear if Chrome was allowed to load a style sheet or a picture, one try from inside
  the page tells. It is sent as the page would send it, with its cookies, and nobody can read the
  answer.

So a host can get the same request twice, and can guess from it that an extension like this one is
at work. About you it learns nothing new.

**What a website can see.** The style sheets of okdark can be seen by the scripts of the page. So a
website can find out that you use okdark. Nothing in them is about you.

**What you give away yourself.** "copy report" puts the name of the site, versions and numbers on
your clipboard, and "export" writes your settings with your list of sites into a file. Both happen
only when you press them, and nothing is sent.

**The rules of the store.** The use of the data that okdark handles complies with the User Data
Policy of the Chrome Web Store, including the Limited Use requirements.

**Questions:** on the page for issues of the repository.

## 7. Pictures

| Picture     | Size                    | Needed    | State                                                                                                                                                  |
| ----------- | ----------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Icon        | 128 x 128, PNG          | yes       | done, in the package: `public/icon/128.png`, the "ok" of the pen. The drawing has 96 x 94 pixels, the store asks for 96 x 96 with free space around it |
| Screenshots | 1280 x 800, 1 to 5      | 1 of them | not made yet in the look of `98f180f`                                                                                                                  |
| Small tile  | 440 x 280, PNG or JPEG  | no        | not made                                                                                                                                               |
| Large tile  | 1400 x 560, PNG or JPEG | no        | not made                                                                                                                                               |

Screenshots have square corners and no margin. The store shows them at 640 x 400, so letters have to
be large. They come from test pages (`tests/fixtures`) and not from real websites, because those show
names and brands of others. What the 5 can show: a light page before and after, the popup over a
page, a page with logos, a chart and a photo, the list of sites on the options page, and a dark page
that is left alone.

## 8. What waits for the owner

1. **Where the privacy text stands.** The store wants its public address. The repository is public
   since 30.12.2026, so a file in it would do. Proposal: section 6 in a file of its own. It is not
   made yet.
2. **A notice at the first start.** From everything that handles user data the store wants more than
   a privacy policy: the user sees inside the product what is handled, and agrees with a click
   before it begins. A text in the store is not enough ("Disclosures in the Chrome Web Store
   description or inline installation page do not satisfy this requirement", question 10 on user
   data). Question 3 wants to know about data that stays on the computer too. If the click is wanted
   for it as well is not said. By the letter okdark does not do it: it begins as soon as it is
   installed. And what it keeps about the sites that were visited has to be described in its own
   pages as well (policy "Limited Use"). The options page does that since `ae6e14f`: the section
   "your data", with a button that deletes what is kept. Proposal for the first start: a page with
   the same paragraph and one button. It is not built.
3. **The name and the address that everybody sees** (section 1, step 2).
4. **"Unlisted" first or "Public" at once.** Proposal: unlisted, until a few people have used it.
5. **The summary** of section 2 in place of the one in the manifest. Proposal: yes.
6. The name and the look (STATUS.md, open questions 3 and 4). The pictures come after that.

## 9. What the sentences rest on

Nothing in sections 2 to 6 is said without a test, a number or a place in the code. When one of
these changes, the sentence changes.

| Sentence                                                     | It rests on                                                                                                                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| shows light websites in dark colours                         | the light share of the test pages and of real ones before and with okdark: STATUS.md, "Test runs" and "Real pages". Wikipedia 94.7% and 2.0%, a repository on GitHub 88.7% and 1.0%              |
| the page itself stays as it was written                      | the document of each of the 57 test pages is the same with and without okdark (STATUS.md, "Test runs")                                                                                           |
| a blue button stays blue                                     | `#0d6efd`, the button of fixture F04, becomes `rgb(4, 101, 239)`                                                                                                                                 |
| logos, icons and charts, photos                              | fixtures F60 to F62, REWRITE-RULES.md section 18                                                                                                                                                 |
| dark by itself is left alone, and so is a dark header        | fixtures F11 (no pixel is another one) and F12                                                                                                                                                   |
| 4 looks, how black the ground gets                           | `PRESETS` in `src/core/color/roles.ts`. The band in the popup has 35 greys, from `#222222` to `#000000`                                                                                          |
| films, maps, games and documents that a page draws by itself | limit L7                                                                                                                                                                                         |
| longer on the first visit, quicker later                     | the start page of GitHub: the first paint comes after 320 ms without okdark, after 800 to 872 on the first visit and after 428 to 468 on the second (STATUS.md, "Cost")                          |
| what is kept, and for how long                               | ARCHITECTURE.md sections 5 and 6, RUNTIME.md section 12: `src/core/settings/schema.ts`, `src/background/verdicts.ts`, `src/background/start.ts` (the limits), `idOf()` in `src/engine/sheets.ts` |
| nothing is stored of a private window                        | `src/background/messages.ts` and `src/background/images.ts` look at the tab, `src/engine/cache.ts` does not even ask. Tests in `tests/unit/background/messages.test.ts` and `images.test.ts`     |
| what is loaded, with and without cookies                     | ARCHITECTURE.md section 8, "Network". `tests/e2e/requests.spec.ts` counts the requests at the server                                                                                             |
| "small" and "fast"                                           | nothing. That is why the texts do not say it                                                                                                                                                     |
