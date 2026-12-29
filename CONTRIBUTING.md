# Contributing

Bug reports, ideas and pull requests are welcome. Reports from people who read braille or use a screen reader, and from anyone who has printed an overlay, matter most.

## Add a panel

The easy way is to [fill in the form](https://github.com/hunterrholderfield/feelplate/issues/new?template=panel.yml) and paste your panel file. To do it as a pull request:

1. Hold the paper test against the appliance and make sure it fits.
2. Fill in the maker and the model number on the Print step, and save the panel file.
3. Put it in `panels/`, named like `maker-model.json`, in small letters, digits and hyphens.
4. Run `npm run library`. It checks the file and updates the list.

Only add panels you have measured yourself.

## Change the code

1. Run `npm start` and open <http://localhost:8080>. There is nothing to install.
2. Make your change and run `npm test`.
3. If you changed a shape, open the STL in a slicer and say which one you used.

A few things to keep to:

- Everything works from the keyboard, and changes are announced to screen readers.
- The photo never leaves the computer. No servers, accounts or tracking.
- Plain JavaScript, no build step, no packages to install.
- Orange on screen means something raised, or something to grab.
- Never guess in silence. If braille doesn't fit or can't be written, say so.

By contributing, you agree that your work is released under the MIT License.
