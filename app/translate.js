/* Runs after the page is read and before its scripts, which look at the words in it. */
document.title = tr(document.title);
I18n.page(document.body);
