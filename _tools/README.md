# Maintaining nyu.sh

GitHub Pages serves the checked-in HTML from the root of master. To update the individual pages, work index, search metadata and sitemap, run these commands at the repository root with Python 3.9 or newer and Beautiful Soup 4 installed.

```sh
python3 -B _tools/build.py
python3 -B _tools/check.py
```

- Edit essays in `politicsofcode/index.html`. Match the article ID and heading link, then add a summary under that ID in `_tools/post_descriptions.json`.
- Edit the cards in `portfolio/CreativeCoding/index.html`. The href is the stable local slug with a trailing slash. The optional data-website is the destination of the preview button. Update `_tools/project_descriptions.json` using the exact project title.
- Edit poems in `portfolio/Poems/index.html` or `english.html`. Keep the order of the cards and articles in sync and give each card a unique, stable slug ending in a slash.
- For photo galleries, keep the page title and description in the existing head and link thumbnails to the originals. The build reads the title, description and image URLs from each gallery.
- For other collections and the homepage, edit the metadata in `_tools/build.py`. Review the generated HTML and commit it with the source changes. If you remove or rename an entry, remove its old generated file or leave a redirect for existing links.

The hexadecimal text file in the root is the public IndexNow verification file. Keep it available at the same URL. The robots file advertises the sitemap to crawlers.
