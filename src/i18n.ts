import type { ReportLang } from "./types.js";

export const LANGS: ReportLang[] = ["de", "en", "ru"];

export function parseLang(value: string | undefined): ReportLang {
  if (!value) {
    return "en";
  }
  if (value === "de" || value === "en" || value === "ru") {
    return value;
  }
  throw new Error("Unsupported --lang. Use de, en, or ru.");
}

type CheckCopy = {
  title: string;
  meaningPass: string;
  meaningWarn?: string;
  meaningFail: string;
  fix: string;
  time: string;
};

export interface Messages {
  reportTitle: string;
  scoreLabel: string;
  dateLabel: string;
  trafficTitle: string;
  fixesTitle: string;
  noFixes: string;
  printButton: string;
  pdfHint: string;
  historyUp: string;
  historyDown: string;
  historySame: string;
  historyFixed: string;
  historyRegressed: string;
  scoreNote: string;
  llmsNote: string;
  compareTitle: string;
  compareLeader: string;
  compareGaps: string;
  compareNoGaps: string;
  compareCheck: string;
  badgeAlt: string;
  generateIntro: string;
  generateRobotsWarning: string;
  warningsTitle: string;
  checks: Record<string, CheckCopy>;
  warnings: Record<string, string>;
}

const en: Messages = {
  reportTitle: "Website check for AI assistants",
  scoreLabel: "Score",
  dateLabel: "Checked on",
  trafficTitle: "What AI can already see",
  fixesTitle: "What to fix first",
  noFixes: "Nothing urgent. Keep the site details, questions, and crawler access up to date.",
  printButton: "Print or save as PDF",
  pdfHint:
    "A local PDF file is not generated, because a reliable PDF engine would be a heavy extra dependency. Open this HTML file and use Print or save as PDF.",
  historyUp: "Last time the score was {prev}, now it is {now}. The site improved by {delta} points.",
  historyDown: "Last time the score was {prev}, now it is {now}. The site dropped by {delta} points.",
  historySame: "The score is unchanged since the last check: {now}.",
  historyFixed: "Fixed since last time",
  historyRegressed: "Worse since last time",
  scoreNote:
    "A high score means the site is technically ready for AI search. It does not guarantee that ChatGPT or Perplexity will recommend the business.",
  llmsNote:
    "llms.txt is a short card for AI systems. According to Google it does not improve ranking in regular Google search.",
  compareTitle: "Comparison with competitors",
  compareLeader: "Ahead on this check",
  compareGaps: "What your site is missing compared with the strongest competitor",
  compareNoGaps: "Your site is not behind the compared competitors on these checks.",
  compareCheck: "Check",
  badgeAlt: "AI visibility score",
  generateIntro: "Starter files for your website. Copy them onto the site, then run the check again.",
  generateRobotsWarning:
    "Separate bot rules can switch off general Disallow rules. Check robots.txt by hand after publishing.",
  warningsTitle: "Details worth checking",
  checks: {
    "llms-txt": {
      title: "Short card for AI assistants",
      meaningPass: "Assistants can read a short summary of the business.",
      meaningFail: "AI assistants do not find a short card with the business name, city, and phone.",
      fix: "Publish a simple /llms.txt page with the business name, city, phone, website, and main pages.",
      time: "about 20 minutes",
    },
    "robots-ai": {
      title: "Permission for AI crawlers",
      meaningPass: "The main AI crawlers are allowed to read the site.",
      meaningWarn: "The main AI crawlers can read the site, but robots.txt is missing or recommended crawlers need an explicit Allow rule.",
      meaningFail: "Some AI crawlers are blocked, so assistants may skip the site.",
      fix: "Allow GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, and Google-Extended in robots.txt.",
      time: "about 15 minutes",
    },
    "local-business": {
      title: "Business details for machines",
      meaningPass: "The site tells assistants the business name, address, phone, and website.",
      meaningFail: "AI cannot reliably read who you are, where you are, and how to call you.",
      fix: "Add business details in the page code: name, address, phone, and website. A personal profile with name, job, website, and contact also works.",
      time: "about 45 minutes",
    },
    faq: {
      title: "Answers to common customer questions",
      meaningPass: "AI can see answers to frequent customer questions.",
      meaningFail: "AI does not see answers to frequent customer questions.",
      fix: "Add a questions-and-answers block on the website, for example opening hours, prices, parking, and booking.",
      time: "about 40 minutes",
    },
    sitemap: {
      title: "List of website pages",
      meaningPass: "Search systems can find the list of pages on the site.",
      meaningFail: "There is no clear list of pages, so some pages may stay hidden.",
      fix: "Publish /sitemap.xml with the main pages of the website.",
      time: "about 20 minutes",
    },
    "meta-description": {
      title: "Short description in search",
      meaningPass: "The site has a short description that names the offer.",
      meaningFail: "The site has no short description, so assistants and search results guess the offer.",
      fix: "Write one or two sentences that name the business, the city, and what customers get.",
      time: "about 10 minutes",
    },
    "open-graph": {
      title: "Preview when the site is shared",
      meaningPass: "When someone shares the site, the title, text, and image are ready.",
      meaningFail: "A shared link may show a blank or random preview.",
      fix: "Add a share title, description, website address, and image for social previews.",
      time: "about 20 minutes",
    },
    homepage: {
      title: "Website availability",
      meaningPass: "The homepage opened correctly.",
      meaningFail: "The homepage could not be opened.",
      fix: "Make sure the website is public and opens in a browser.",
      time: "depends on hosting",
    },
  },
  warnings: {
    "empty-name": "The business name in the machine-readable details is empty.",
    phone: "The phone number does not look like a real phone number.",
    "url-mismatch": "The website address in the business details does not match this site.",
    address: "The address is missing a city or postal code.",
    hours: "Opening hours are missing.",
    "name-mismatch": "The business name in the details does not match the name on the page.",
    "same-as": "There are no links to Google Maps or social profiles.",
    "person-job-title": "The personal profile is missing a job title.",
    "person-profiles": "The personal profile has no LinkedIn or GitHub link.",
  },
};

const de: Messages = {
  reportTitle: "Website-Check für KI-Assistenten",
  scoreLabel: "Punktzahl",
  dateLabel: "Geprüft am",
  trafficTitle: "Was die KI schon sehen kann",
  fixesTitle: "Was zuerst zu tun ist",
  noFixes: "Nichts Dringendes. Halten Sie Angaben, Fragen und den Zugang für KI aktuell.",
  printButton: "Drucken oder als PDF speichern",
  pdfHint:
    "Eine PDF-Datei wird lokal nicht erzeugt, weil eine zuverlässige PDF-Engine eine schwere Zusatzabhängigkeit wäre. Öffnen Sie diese HTML-Datei und nutzen Sie Drucken oder Als PDF speichern.",
  historyUp: "Beim letzten Mal waren es {prev} Punkte, jetzt {now}. Die Seite ist um {delta} Punkte besser.",
  historyDown: "Beim letzten Mal waren es {prev} Punkte, jetzt {now}. Die Seite ist um {delta} Punkte schlechter.",
  historySame: "Die Punktzahl ist seit der letzten Prüfung gleich: {now}.",
  historyFixed: "Seit der letzten Prüfung behoben",
  historyRegressed: "Seit der letzten Prüfung schlechter",
  scoreNote:
    "Eine hohe Punktzahl heißt: Die Seite ist technisch bereit für KI-Suche. Das ist keine Garantie, dass ChatGPT oder Perplexity den Betrieb empfehlen.",
  llmsNote:
    "llms.txt ist eine kurze Karte für KI-Systeme. Laut Google verbessert sie das Ranking in der normalen Google-Suche nicht.",
  compareTitle: "Vergleich mit Wettbewerbern",
  compareLeader: "Vorn bei dieser Prüfung",
  compareGaps: "Was Ihrer Seite im Vergleich zum stärksten Wettbewerber fehlt",
  compareNoGaps: "Ihre Seite liegt bei diesen Prüfungen nicht hinter den verglichenen Wettbewerbern.",
  compareCheck: "Prüfung",
  badgeAlt: "KI-Sichtbarkeitswert",
  generateIntro:
    "Startdateien für Ihre Website. Kopieren Sie sie auf die Seite und starten Sie den Check erneut.",
  generateRobotsWarning:
    "Eigene Bot-Regeln können allgemeine Disallow-Regeln außer Kraft setzen. Prüfen Sie robots.txt nach dem Veröffentlichen von Hand.",
  warningsTitle: "Angaben, die Sie prüfen sollten",
  checks: {
    "llms-txt": {
      title: "Kurze Karte für KI-Assistenten",
      meaningPass: "Assistenten können eine kurze Zusammenfassung des Betriebs lesen.",
      meaningFail: "KI-Assistenten finden keine kurze Karte mit Name, Ort und Telefon.",
      fix: "Veröffentlichen Sie eine einfache Seite /llms.txt mit Name, Ort, Telefon, Website und den wichtigsten Seiten.",
      time: "etwa 20 Minuten",
    },
    "robots-ai": {
      title: "Erlaubnis für KI-Crawler",
      meaningPass: "Die wichtigsten KI-Crawler dürfen die Seite lesen.",
      meaningWarn: "Die wichtigsten KI-Crawler dürfen die Seite lesen, aber robots.txt fehlt oder empfohlene Crawler brauchen eine ausdrückliche Erlaubnis.",
      meaningFail: "Einige KI-Crawler sind gesperrt, deshalb kann die KI die Seite übergehen.",
      fix: "Erlauben Sie GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot und Google-Extended in robots.txt.",
      time: "etwa 15 Minuten",
    },
    "local-business": {
      title: "Betriebsdaten für Maschinen",
      meaningPass: "Die Seite nennt der KI Name, Adresse, Telefon und Website.",
      meaningFail: "Die KI kann nicht sicher lesen, wer Sie sind, wo Sie sind und wie man Sie anruft.",
      fix: "Tragen Sie Name, Adresse, Telefon und Website in die Seitendaten ein. Ein Personenprofil mit Name, Beruf, Website und Kontakt geht ebenfalls.",
      time: "etwa 45 Minuten",
    },
    faq: {
      title: "Antworten auf häufige Kundenfragen",
      meaningPass: "Die KI sieht Antworten auf häufige Fragen Ihrer Kunden.",
      meaningFail: "Die KI sieht keine Antworten auf häufige Fragen Ihrer Kunden.",
      fix: "Fügen Sie einen Block mit Fragen und Antworten ein, zum Beispiel zu Öffnungszeiten, Preisen, Parken und Terminen.",
      time: "etwa 40 Minuten",
    },
    sitemap: {
      title: "Liste der Seiten",
      meaningPass: "Suchsysteme finden die Liste der Seiten.",
      meaningFail: "Es gibt keine klare Seitenliste, deshalb können Seiten unsichtbar bleiben.",
      fix: "Veröffentlichen Sie /sitemap.xml mit den wichtigsten Seiten der Website.",
      time: "etwa 20 Minuten",
    },
    "meta-description": {
      title: "Kurze Beschreibung in der Suche",
      meaningPass: "Die Seite hat eine kurze Beschreibung des Angebots.",
      meaningFail: "Es fehlt eine kurze Beschreibung, deshalb raten Suche und KI, was Sie anbieten.",
      fix: "Schreiben Sie ein bis zwei Sätze mit Betriebsname, Ort und Nutzen für Kunden.",
      time: "etwa 10 Minuten",
    },
    "open-graph": {
      title: "Vorschau beim Teilen",
      meaningPass: "Beim Teilen sind Titel, Text und Bild vorbereitet.",
      meaningFail: "Ein geteilter Link kann leer oder zufällig aussehen.",
      fix: "Hinterlegen Sie Titel, Beschreibung, Adresse und Bild für die Vorschau.",
      time: "etwa 20 Minuten",
    },
    homepage: {
      title: "Erreichbarkeit der Website",
      meaningPass: "Die Startseite ließ sich öffnen.",
      meaningFail: "Die Startseite ließ sich nicht öffnen.",
      fix: "Prüfen Sie, ob die Website öffentlich ist und im Browser öffnet.",
      time: "hängt vom Hosting ab",
    },
  },
  warnings: {
    "empty-name": "Der Betriebsname in den maschinenlesbaren Angaben ist leer.",
    phone: "Die Telefonnummer sieht nicht wie eine echte Telefonnummer aus.",
    "url-mismatch": "Die Website-Adresse in den Betriebsdaten passt nicht zu dieser Seite.",
    address: "In der Adresse fehlen Ort oder Postleitzahl.",
    hours: "Die Öffnungszeiten fehlen.",
    "name-mismatch": "Der Name in den Betriebsdaten stimmt nicht mit dem Namen auf der Seite überein.",
    "same-as": "Es fehlen Links zu Google Maps oder sozialen Profilen.",
    "person-job-title": "Im Personenprofil fehlt die Berufsbezeichnung.",
    "person-profiles": "Im Personenprofil fehlen Links zu LinkedIn oder GitHub.",
  },
};

const ru: Messages = {
  reportTitle: "Проверка сайта для ИИ-помощников",
  scoreLabel: "Балл",
  dateLabel: "Проверено",
  trafficTitle: "Что ИИ уже видит",
  fixesTitle: "Что исправить в первую очередь",
  noFixes: "Срочного ничего нет. Держите сведения, ответы и доступ для ИИ в актуальном виде.",
  printButton: "Печать или сохранить как PDF",
  pdfHint:
    "Локальный PDF-файл не создаётся, потому что надёжный PDF-движок был бы тяжёлой зависимостью. Откройте этот HTML-файл и используйте печать или сохранение в PDF.",
  historyUp: "В прошлый раз было {prev}, сейчас {now}. Сайт стал лучше на {delta} баллов.",
  historyDown: "В прошлый раз было {prev}, сейчас {now}. Сайт стал хуже на {delta} баллов.",
  historySame: "Балл с прошлой проверки не изменился: {now}.",
  historyFixed: "Исправлено с прошлого раза",
  historyRegressed: "Стало хуже с прошлого раза",
  scoreNote:
    "Высокий балл значит, что сайт технически готов к поиску через ИИ. Это не гарантия, что ChatGPT или Perplexity порекомендуют компанию.",
  llmsNote:
    "llms.txt — короткая карточка для систем ИИ. По данным Google она не улучшает позиции в обычном поиске Google.",
  compareTitle: "Сравнение с конкурентами",
  compareLeader: "Кто впереди по этой проверке",
  compareGaps: "Чего не хватает вашему сайту по сравнению с лучшим конкурентом",
  compareNoGaps: "По этим проверкам ваш сайт не отстаёт от сравниваемых конкурентов.",
  compareCheck: "Проверка",
  badgeAlt: "Балл видимости для ИИ",
  generateIntro: "Стартовые файлы для сайта. Скопируйте их на сайт и запустите проверку снова.",
  generateRobotsWarning:
    "Отдельные правила для ботов могут отключить общие запреты Disallow. После публикации проверьте robots.txt вручную.",
  warningsTitle: "Сведения, которые стоит проверить",
  checks: {
    "llms-txt": {
      title: "Короткая карточка для ИИ",
      meaningPass: "Помощники могут прочитать краткое описание бизнеса.",
      meaningFail: "ИИ не находит короткую карточку с названием, городом и телефоном.",
      fix: "Опубликуйте простую страницу /llms.txt с названием, городом, телефоном, сайтом и главными страницами.",
      time: "около 20 минут",
    },
    "robots-ai": {
      title: "Разрешение для роботов ИИ",
      meaningPass: "Основные роботы ИИ могут читать сайт.",
      meaningWarn: "Основные роботы ИИ могут читать сайт, но файла robots.txt нет или рекомендуемым роботам нужно явное разрешение.",
      meaningFail: "Часть роботов ИИ закрыта, поэтому помощники могут пропустить сайт.",
      fix: "Разрешите GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot и Google-Extended в robots.txt.",
      time: "около 15 минут",
    },
    "local-business": {
      title: "Данные бизнеса для машин",
      meaningPass: "Сайт сообщает ИИ название, адрес, телефон и сайт.",
      meaningFail: "ИИ не может уверенно понять, кто вы, где вы и как вам позвонить.",
      fix: "Добавьте в данные страницы название, адрес, телефон и сайт. Подойдёт и личный профиль с именем, должностью, сайтом и контактом.",
      time: "около 45 минут",
    },
    faq: {
      title: "Ответы на частые вопросы клиентов",
      meaningPass: "ИИ видит ответы на частые вопросы клиентов.",
      meaningFail: "ИИ не видит ответы на частые вопросы клиентов.",
      fix: "Добавьте блок вопросов и ответов: часы работы, цены, парковка, запись.",
      time: "около 40 минут",
    },
    sitemap: {
      title: "Список страниц сайта",
      meaningPass: "Поисковые системы видят список страниц.",
      meaningFail: "Нет понятного списка страниц, поэтому часть страниц может остаться скрытой.",
      fix: "Опубликуйте /sitemap.xml со списком главных страниц сайта.",
      time: "около 20 минут",
    },
    "meta-description": {
      title: "Короткое описание в поиске",
      meaningPass: "У сайта есть короткое описание предложения.",
      meaningFail: "Короткого описания нет, поэтому поиск и ИИ угадывают, что вы предлагаете.",
      fix: "Напишите одно-два предложения с названием, городом и пользой для клиента.",
      time: "около 10 минут",
    },
    "open-graph": {
      title: "Превью при отправке ссылки",
      meaningPass: "При отправке ссылки готовы заголовок, текст и картинка.",
      meaningFail: "Отправленная ссылка может выглядеть пустой или случайной.",
      fix: "Добавьте заголовок, описание, адрес сайта и картинку для превью.",
      time: "около 20 минут",
    },
    homepage: {
      title: "Доступность сайта",
      meaningPass: "Главная страница открылась.",
      meaningFail: "Главную страницу не удалось открыть.",
      fix: "Проверьте, что сайт открыт для всех и открывается в браузере.",
      time: "зависит от хостинга",
    },
  },
  warnings: {
    "empty-name": "Название бизнеса в машиночитаемых данных пустое.",
    phone: "Телефон не похож на настоящий номер.",
    "url-mismatch": "Адрес сайта в данных бизнеса не совпадает с этим сайтом.",
    address: "В адресе нет города или индекса.",
    hours: "Часы работы не указаны.",
    "name-mismatch": "Название в данных бизнеса не совпадает с названием на странице.",
    "same-as": "Нет ссылок на Google Maps или соцсети.",
    "person-job-title": "В личном профиле нет должности.",
    "person-profiles": "В личном профиле нет ссылок на LinkedIn или GitHub.",
  },
};

const CATALOG: Record<ReportLang, Messages> = { de, en, ru };

export function messages(lang: ReportLang): Messages {
  return CATALOG[lang];
}

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}
