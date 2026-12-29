# Chrome Web Store: what to enter

The texts for the store (M9, task 5). The owner submits, nobody else. Section 1 says in which order,
sections 2 to 7 are what goes into the fields, section 8 is what only he can decide.

What this page says about data and requests is [ARCHITECTURE.md](ARCHITECTURE.md), sections 4 to 8,
in plain words, checked against the code of `54cba75`. Whoever changes the one changes the other.
What it says about the store comes from <https://developer.chrome.com/docs/webstore/>, read on
29.12.2026.

## 1. In this order

1. **Decide** what section 8 lists.
2. **Account.** Register in the developer dashboard of the store: a Google account with 2-Step
   Verification, the developer agreement, and a fee that is paid once. The docs do not say how much.
   They suggest an account that is used for nothing else, because its e-mail address cannot be
   changed later. The publisher name and the contact address are shown to everybody.
3. **Package.** Set the version (M9, task 6), then `pnpm release`. It makes the zip, looks at what
   is in it, tries it in a new browser and says where it lies.
4. **Upload** it with "Add new item".
5. **Store listing:** section 2, and the pictures of section 7.
6. **Privacy:** sections 3 to 5, and the address of the page that has the text of section 6.
7. **Distribution:** free, all regions. "Unlisted" is good for a first try: only who has the address
   can install it. "Public" puts it into the store.
8. **Submit for review.** Most reviews take a few days, some a few weeks. Access to all websites and
   much code make them longer, and okdark has both. The dialog has a box for publishing right after
   the review. With the box empty there are 30 days to do it by hand.

## 2. Store listing

| Field             | What to enter                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| Name              | okdark. It comes from the manifest, at most 75 characters                                      |
| Summary           | comes from the manifest too: `description` in `wxt.config.ts`, at most 132 characters          |
| Category          | Accessibility. The docs of the store name dark mode tools as an example for it                 |
| Language          | English                                                                                        |
| Homepage, support | the address of the repository and of its issues, when it is public                             |
| Video             | none                                                                                           |
| Test instructions | "No account is needed. Open any light website: it is dark. The popup has the switches for it." |

**The summary** in the manifest is today "Dark mode for every website. Small, fast, and it never
touches the page." The numbers of today do not carry "small, fast" (STATUS.md, "Bench"). This one
says what it does, in 126 characters:

```
Dark mode for every website. Each colour is changed for what it is used for, and pages that are dark already stay as they are.
```

**The detailed description.** One paragraph is one line here, so that it can be copied.

```
okdark shows light websites in dark colours. It reads the style sheets of a page and puts one of its own beside each of them, with the same rules and changed colours. The page itself stays as it was written.

What it does
- Backgrounds, text, lines, forms and shadows are changed, each for what it is used for. A blue button stays blue.
- Logos, icons and charts in image files are changed too when they would be hard to see. Photos keep their colours.
- A page that is dark by itself is left alone, and so is a dark header on a light page.
- You switch it on or off for one site or everywhere, pick one of 4 looks, and set how black the ground gets.
- A second mode, Invert, is for pages where the first one does not work well.
- "Check this page" counts the texts that are hard to read.
- Your settings can be saved to a file and read again.

What it does not do
- Films, maps, games and documents that a page draws by itself, point by point, stay as they are.
- Chrome lets no extension work on its own pages and in the Chrome Web Store.
- A page with very large style sheets takes a moment longer on the first visit. The next visits are quicker.
- Two extensions of this kind change the same colours twice, so switch the other one off.

Your data
To change the colours okdark has to read the style sheets and the pictures of the pages that you open. On your computer it keeps your settings, a list of the sites that are dark by themselves, and the colours that it has worked out for each site, with the addresses of its style sheets and of some of its pages. Nothing is sent to us or to anybody else. There is no account, no advertising and no counting of what you do. Nothing is stored of the pages in a private window.
```

It keeps the rules of the store: it begins with what okdark does, the word people search for,
"dark", comes 4 times (more than 5 count as spam), and it names no site, no brand and no other
extension.

## 3. Single purpose

```
okdark shows light websites in dark colours.
```

## 4. Why each permission

| Permission           | Reason to enter                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`            | Keeps the settings of the user: on or off, the list of sites, the look. Keeps the names of sites that are dark by themselves, so that they are left alone from the first moment. In memory only, until Chrome is closed: the state of each tab for the icon and the popup, and pictures with new colours.                                                                                                                             |
| `unlimitedStorage`   | The colours that were worked out for the style sheets of a site are kept in a database, so that the next visit is quicker. okdark limits it itself: 2 MB for one site and 64 MB in all. With this permission Chrome does not delete it when space gets short.                                                                                                                                                                         |
| `scripting`          | Starts the 2 scripts of the package on the sites that are switched on: before a page shows anything, and in tabs that are open already when okdark is installed or a site is switched on. A site that is switched off gets neither of them. Scripts that stand in the manifest cannot follow the list of the user.                                                                                                                    |
| `declarativeContent` | Shows the grey toolbar icon on the sites that are switched off. Chrome compares the address by itself, so okdark does not have to look at each page that is opened.                                                                                                                                                                                                                                                                   |
| Access to all sites  | Any website can be a light one, and a page has to be dark before it is shown. A click on the icon (`activeTab`) would come too late. On a page that is switched on okdark reads the style sheets and the pictures and adds style sheets of its own. The background part reads the style sheets and pictures that the page has loaded from other hosts, because a script in the page may not read them. It sends no cookies with that. |

**Remote code:** none. All code is in the package. What is loaded from the network are style sheets
and pictures of the page. They are read as data, and no script is ever made from them.
`pnpm release` looks for it.

`unlimitedStorage` is the weakest of them. okdark keeps its own limit, and when the database is gone
it loses nothing but time. A reviewer can ask for less, and a list without it would be shorter: see
section 8.

## 5. Data usage

The dashboard has 2 groups of boxes. The docs do not list them, so here is what is true, to tick
what fits.

**What okdark handles.** What stays on the computer counts too (question 3 of the store's questions
and answers on user data).

| Kind of data                  | Handled | Why                                                                                                                                                   |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Website content and resources | yes     | style sheets and pictures are read to change their colours                                                                                            |
| Web browsing activity         | yes     | names of sites, addresses of style sheets and of some pages are kept on the computer, for the settings and for a quicker next visit. Nobody gets them |
| Everything else               | no      | no name, no e-mail address, no password, no payment, no health, no messages, no location, nothing that is typed, no record of clicks                  |

Question 9 asks for strong encryption of user data "at rest". okdark has none of its own: what it
keeps lies in the profile of Chrome, like the data of any other extension.

**What the owner certifies.** The policy is called "Limited Use". All of it holds, because nothing
leaves the computer: the data is not sold and given to nobody, it serves the single purpose and
nothing else, it is not used for advertising or to judge if somebody gets a credit, and no person
reads it.

## 6. Privacy policy

This text has to stand on a page with a public address. It begins below the line and ends with this
section. Its last line needs the repository to be public.

---

**Privacy policy of okdark**

okdark is an extension for Chrome that shows light websites in dark colours. It sends nothing about
you to us or to anybody else. It has no server, no account and no advertising, and it does not count
what you do.

**What it reads.** On the pages where it is switched on: the style sheets, the colours of the
elements, and the pictures. Of the texts it only looks where they are and which colours they have.
What they say is not kept and not sent.

**What it keeps, on your computer only**

| What                                                                                                                                                                             | For how long                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Your settings: on or off, the look, and the sites that you have switched off or given a mode of their own                                                                        | until you change them, press "Reset" on the options page, or remove okdark                                                     |
| The names of sites that are dark by themselves, or were, each with a time, at most 500. And if Chrome's own dark mode is on                                                      | until okdark is removed. Over 500 the oldest ones go                                                                           |
| For each site: the addresses of its style sheets and the colours that were worked out for them. When a page has styles in itself that name a picture: the address of the page    | until okdark or Chrome is updated. At most 2 MB for a site and 64 MB in all: what was not used for the longest time goes first |
| In memory: pictures with new colours and their addresses, how many style sheets of each tab were changed, and which mode a site had before you switched it off with the shortcut | until Chrome is closed                                                                                                         |

**How to delete it.** One site: remove it from the list on the options page. All settings: "Reset"
on the same page. Everything: remove okdark from Chrome.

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

**What you give away yourself.** "Copy report" puts the name of the site, versions and numbers on
your clipboard, and "Export" writes your settings with your list of sites into a file. Both happen
only when you press them, and nothing is sent.

**The rules of the store.** The use of the data that okdark handles complies with the User Data
Policy of the Chrome Web Store, including the Limited Use requirements.

**Questions:** on the page for issues of the repository.

## 7. Pictures to make

None of them exists yet.

| Picture     | Size                    | Needed    | Note                                                                                                                                                                |
| ----------- | ----------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Icon        | 128 x 128, PNG          | yes       | in the package. The drawing has to leave space: 96 x 96 for a square one, about 112 across for a round one. Today it fills 128 x 125. A dark one needs a light edge |
| Screenshots | 1280 x 800, 1 to 5      | 1 of them | square corners, no margin. The store shrinks them to 640 x 400, so letters have to be large                                                                         |
| Small tile  | 440 x 280, PNG or JPEG  | no        |                                                                                                                                                                     |
| Large tile  | 1400 x 560, PNG or JPEG | no        |                                                                                                                                                                     |

What the 5 screenshots could show: a light page before and after, the popup over a page, a page with
logos, a chart and a photo, the list of sites on the options page, and a dark page that is left
alone. They should come from test pages (`tests/fixtures`) and not from real websites, because those
show names and brands of others.

## 8. What waits for the owner

1. **Where the privacy text stands.** The store wants its public address. A file in the public
   repository would do. As long as the repository is not public (M9, task 7) there is no such place.
2. **A notice at the first start.** From everything that handles user data the store wants more than
   a privacy policy: the user sees inside the product what is handled, and agrees with a click
   before it begins. A text in the store is not enough ("Disclosures in the Chrome Web Store
   description or inline installation page do not satisfy this requirement", question 10 on user
   data). Question 3 wants to know about data that stays on the computer too. If the click is wanted
   for it as well is not said. By the letter okdark does not do it: it begins as soon as it is
   installed. And what it keeps about the sites that were visited has to be described in its own
   pages as well (policy "Limited Use"). They do not do that yet. Proposal: a page at the first
   start with the paragraph "Your data" and one button, and the same paragraph on the options page,
   with a button that deletes what is kept. Neither is built.
3. **`unlimitedStorage`:** keep it, or take it out before the first version. Proposal: take it out,
   after a test that a write which Chrome refuses does no harm.
4. **The name and the address that everybody sees** (section 1, step 2).
5. **"Unlisted" first or "Public" at once.** Proposal: unlisted, until a few people have used it.
6. **The summary** of section 2 in place of the one in the manifest.
7. The name and the look, as before (STATUS.md, open questions 3 and 4), and the pictures.
