# وَرّاق | Warraq

Write Arabic books on Windows. Organise chapters and volumes, quote a passage from the Qur’an or Sunnah, and export the whole book or one volume to Word or PDF.

Built with help from AI. The editor works offline. Translation is optional and uses a local model.

## Run from source

Install Node.js 24 and npm. The first build needs internet access to download the dependencies, dictionaries and [reference texts](docs/SOURCES.md).

~~~sh
npm ci --ignore-scripts
node node_modules/electron/install.js
npm run dev
~~~

On Windows, install NSIS 3.x and run **npm run installer:win** to create an unsigned x64 installer. Do not disable Windows security to install it.

## Start writing

Create a book or import a DOCX or PDF with selectable text. Warraq makes an editable copy. Review the text and notes against the original before publishing. Scanned pages need OCR first.

Press **Ctrl+S** to save and **Ctrl+Shift+S** to back up the book. Books and quotations are stored unencrypted in **%APPDATA%\Warraq**. Keep separate copies of your translations and quotation library.

[دليل البدء](docs/START.txt) · [Navigation](docs/AUTHOR-WORKFLOW.md) · [Export and print](docs/BOOK-OUTPUT.md) · [Translation](docs/TRANSLATION.md) · [Sources and licences](docs/SOURCES.md)

## Tests

Run **npm test** for unit tests and **npm run test:desktop** for the desktop workflows.
