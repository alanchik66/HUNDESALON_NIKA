/*
 * ================================================================
 * HUNDESALON NIKA — Page Modules
 * ================================================================
 * Page-specific interactive logic: booking modal, sendmail forms,
 * message draft tools, and smooth hash-link scrolling.
 * Loaded on pages that need specialised behaviour beyond main.js.
 *
 * Version: 2026-04-20
 * ================================================================
 */
document.addEventListener('DOMContentLoaded', () => {
  const PET_PHOTO_MAX_BYTES = 15 * 1024 * 1024;
  const PET_PHOTO_ALLOWED_TYPES = ['image/jpeg', 'image/png'];
  const pageLang = (document.documentElement.lang || 'ru').toLowerCase().slice(0, 2);
  const scrollRoot = document.querySelector('.site-scroll-root');

  const bookingCopyByLang = {
    ru: {
      weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
      services: [
        'Полный груминг собаки',
        'Экспресс-линька',
        'Гигиенический уход',
        'Груминг кошки',
        'СПА-уход',
        'Ваши предложения',
      ],
      fallbackService: 'Выбранная услуга',
      chooseService: 'Выберите услугу',
      chooseBreed: 'Выберите породу или категорию питомца',
      serviceStep: '1. Порода и услуга',
      datetimeStep: '2. Дата и время',
      datetimeTitle: 'Выберите дату и время привода',
      breedLabel: 'Порода или категория',
      serviceLabel: 'Основная услуга',
      priceLabel: 'Ориентировочная цена',
      chooseBreedFirst: 'Сначала выберите породу или категорию питомца',
      noServiceForBreed: 'Для выбранной породы пока нет доступной услуги.',
      chooseDate: 'Выберите дату',
      chooseTime: 'Выберите время привода',
      chooseContact: 'Заполните имя, email и телефон',
      petRegistration: {
        legend: 'Данные питомца для учёта записи',
        intro: 'Данные нужны для внутреннего учёта клиента и питомца и не публикуются на сайте.',
        name: 'Кличка питомца',
        species: 'Вид животного',
        breed: 'Порода',
        age: 'Возраст или дата рождения',
        sex: 'Пол',
        sexChoose: 'Не указан',
        female: 'Самка',
        male: 'Самец',
        tag: 'Номер жетона',
        speciesChoose: 'Выберите вид',
        auto: 'Определяется автоматически по выбранной породе',
        dog: 'Собака',
        cat: 'Кошка',
        smallAnimal: 'Мелкое животное',
        rabbit: 'Кролик',
        guineaPig: 'Морская свинка',
        other: 'Другое',
      },
      choosePrivacy: 'Подтвердите согласие на обработку персональных данных',
      chooseAgb: 'Подтвердите ознакомление с правилами салона (AGB)',
      paymentRedirect: 'Переходим к безопасной онлайн-оплате…',
      paymentUnavailable: "Онлайн-предоплата сейчас недоступна. Можно выбрать оплату в салоне наличными или картой.",
      paymentSuccess: "Предоплата получена. Салон проверит заявку и отдельно подтвердит дату и время по email.",
      paymentChecking: "Проверяем доступность предоплаты и статус записи…",
      paymentVerificationRequired: "Пройдите проверку безопасности перед переходом к оплате.",
      paymentVerificationUnavailable: "Не удалось загрузить проверку безопасности. Попробуйте ещё раз.",
      paymentOption: "Предоплата через Stripe — {amount}",
      paymentContinue: "Перейти к предоплате {amount}",
      paymentTerms: "Предоплата засчитывается в итоговую стоимость. Дату и время подтверждает салон.",
      paymentTermsLink: "Условия",
      paymentStatusTitle: "Оплата и статус записи",
      paymentRefresh: "Обновить статус",
      paymentResume: "Продолжить оплату",
      paymentConfirmed: "Салон подтвердил запись. Подтверждение с датой и временем отправляется на ваш email.",
      paymentAttention: "Предоплата получена, но запись требует проверки салоном. Мы свяжемся с вами по указанным контактам.",
      paymentCancelled: "Оплата не завершена. Можно продолжить её по той же ссылке; новую заявку создавать не нужно.",
      paymentPaused: "Оплата временно приостановлена. Если вы уже оплатили, обновите статус чуть позже, не создавая повторную заявку.",
      paymentPending: "Ожидаем подтверждение оплаты от Stripe. Не создавайте повторную заявку; обновите статус чуть позже.",
      paymentExpired: "Срок этой платёжной ссылки истёк. Откройте форму, чтобы оформить новую заявку.",
      paymentFailed: "Не удалось завершить онлайн-предоплату. Проверьте статус или попробуйте снова.",
      paymentStatusError: "Сейчас не удалось проверить статус. Обновите его позже или свяжитесь с салоном. Повторно платить не нужно.",
      dateInPast: 'Выберите будущую дату',
      fileType: 'Можно загрузить только JPG или PNG',
      fileSize: 'Файл должен быть не больше 15 МБ',
      fileUploadFailed: 'Не удалось загрузить фото. Попробуйте ещё раз или отправьте запись без файла.',
      chooseFile: 'Выбрать файл',
      noFileChosen: 'Файл не выбран',
      summaryTitle: 'Проверьте запись перед отправкой',
      summaryConfirm: 'Подтвердить и отправить',
      summaryEdit: 'Изменить данные',
      labels: {
        service: 'Услуга',
        breed: 'Порода',
        servicePrice: 'Цена',
        date: 'Дата',
        time: 'Время привода',
        name: 'Имя',
        email: 'Email',
        phone: 'Телефон',
        petName: 'Питомец',
        petSpecies: 'Вид животного',
        petBreed: 'Порода питомца',
        petAge: 'Возраст / дата рождения',
        petSex: 'Пол питомца',
        petTag: 'Номер жетона',
        payment: 'Оплата',
        file: 'Файл',
        payNow: 'Онлайн-предоплата',
        payLater: 'Оплата в салоне',
        paySalonCash: 'Наличные в салоне',
        paySalonCard: 'Карта в салоне',
        payOnline: 'Онлайн-предоплата (Stripe)',
        noFile: 'Без файла',
      },
      closeModal: 'Закрыть окно',
      datetimePickDate: 'Сначала выберите дату в календаре',
      datetimePickTime: 'Теперь выберите удобное время привода',
      datetimeDateChosen: 'Дата выбрана',
    },
    uk: {
      weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'],
      services: [
        'Повний грумінг собаки',
        'Експрес-линька',
        'Гігієнічний догляд',
        'Грумінг кота',
        'СПА-догляд',
        'Ваші пропозиції',
      ],
      fallbackService: 'Обрана послуга',
      chooseService: 'Оберіть послугу',
      chooseBreed: 'Оберіть породу або категорію улюбленця',
      serviceStep: '1. Порода та послуга',
      datetimeStep: '2. Дата й час',
      datetimeTitle: 'Оберіть дату й час привезення',
      breedLabel: 'Порода або категорія',
      serviceLabel: 'Основна послуга',
      priceLabel: 'Орієнтовна вартість',
      chooseBreedFirst: 'Спочатку оберіть породу або категорію улюбленця',
      noServiceForBreed: 'Для обраної породи наразі немає доступної послуги.',
      chooseDate: 'Оберіть дату',
      chooseTime: 'Оберіть час привезення',
      chooseContact: 'Заповніть імʼя, email і телефон',
      petRegistration: {
        legend: 'Дані улюбленця для обліку запису',
        intro: 'Дані потрібні для внутрішнього обліку клієнта й улюбленця та не публікуються на сайті.',
        name: 'Кличка улюбленця',
        species: 'Вид тварини',
        breed: 'Порода',
        age: 'Вік або дата народження',
        sex: 'Стать',
        sexChoose: 'Не вказано',
        female: 'Самка',
        male: 'Самець',
        tag: 'Номер жетона',
        speciesChoose: 'Оберіть вид',
        auto: 'Визначається автоматично за обраною породою',
        dog: 'Собака',
        cat: 'Кіт',
        smallAnimal: 'Дрібна тварина',
        rabbit: 'Кролик',
        guineaPig: 'Морська свинка',
        other: 'Інше',
      },
      choosePrivacy: 'Підтвердьте згоду на обробку персональних даних',
      chooseAgb: 'Підтвердьте ознайомлення з правилами салону (AGB)',
      paymentRedirect: 'Переходимо до безпечної онлайн-оплати…',
      paymentUnavailable: "Онлайн-передоплата зараз недоступна. Можна обрати оплату в салоні готівкою або карткою.",
      paymentSuccess: "Передоплату отримано. Салон перевірить заявку та окремо підтвердить дату й час на email.",
      paymentChecking: "Перевіряємо доступність передоплати та статус запису…",
      paymentVerificationRequired: "Пройдіть перевірку безпеки перед переходом до оплати.",
      paymentVerificationUnavailable: "Не вдалося завантажити перевірку безпеки. Спробуйте ще раз.",
      paymentOption: "Передоплата через Stripe — {amount}",
      paymentContinue: "Перейти до передоплати {amount}",
      paymentTerms: "Передоплата зараховується до підсумкової вартості. Дату й час підтверджує салон.",
      paymentTermsLink: "Умови",
      paymentStatusTitle: "Оплата і статус запису",
      paymentRefresh: "Оновити статус",
      paymentResume: "Продовжити оплату",
      paymentConfirmed: "Салон підтвердив запис. Підтвердження з датою й часом надсилається на ваш email.",
      paymentAttention: "Передоплату отримано, але запис потребує перевірки салоном. Ми зв’яжемося з вами за вказаними контактами.",
      paymentCancelled: "Оплату не завершено. Можна продовжити її за тим самим посиланням; нову заявку створювати не потрібно.",
      paymentPaused: "Оплату тимчасово призупинено. Якщо ви вже сплатили, оновіть статус трохи пізніше. Не створюйте повторну заявку.",
      paymentPending: "Очікуємо підтвердження оплати від Stripe. Не створюйте повторну заявку; оновіть статус трохи пізніше.",
      paymentExpired: "Строк цього платіжного посилання минув. Відкрийте форму, щоб оформити нову заявку.",
      paymentFailed: "Не вдалося завершити онлайн-передоплату. Перевірте статус або спробуйте знову.",
      paymentStatusError: "Зараз не вдалося перевірити статус. Оновіть його пізніше або зв’яжіться із салоном. Повторно платити не потрібно.",
      dateInPast: 'Оберіть майбутню дату',
      fileType: 'Можна завантажити лише JPG або PNG',
      fileSize: 'Файл має бути не більше 15 МБ',
      fileUploadFailed: 'Не вдалося завантажити фото. Спробуйте ще раз або надішліть запис без файлу.',
      chooseFile: 'Обрати файл',
      noFileChosen: 'Файл не обрано',
      summaryTitle: 'Перевірте запис перед надсиланням',
      summaryConfirm: 'Підтвердити й надіслати',
      summaryEdit: 'Змінити дані',
      labels: {
        service: 'Послуга',
        breed: 'Порода',
        servicePrice: 'Вартість',
        date: 'Дата',
        time: 'Час привезення',
        name: 'Імʼя',
        email: 'Email',
        phone: 'Телефон',
        petName: 'Улюбленець',
        petSpecies: 'Вид тварини',
        petBreed: 'Порода улюбленця',
        petAge: 'Вік / дата народження',
        petSex: 'Стать улюбленця',
        petTag: 'Номер жетона',
        payment: 'Оплата',
        file: 'Файл',
        payNow: 'Онлайн-передоплата',
        payLater: 'Оплата в салоні',
        paySalonCash: 'Готівка в салоні',
        paySalonCard: 'Картка в салоні',
        payOnline: 'Онлайн-передоплата (Stripe)',
        noFile: 'Без файлу',
      },
      closeModal: 'Закрити вікно',
      datetimePickDate: 'Спочатку оберіть дату в календарі',
      datetimePickTime: 'Тепер оберіть зручний час привезення',
      datetimeDateChosen: 'Дату обрано',
    },
    en: {
      weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      services: [
        'Full dog grooming',
        'Express deshedding',
        'Hygiene care',
        'Cat grooming',
        'SPA care',
        'Your suggestions',
      ],
      fallbackService: 'Selected service',
      chooseService: 'Please select a service',
      chooseBreed: 'Choose your pet’s breed or category',
      serviceStep: '1. Breed and service',
      datetimeStep: '2. Date and time',
      datetimeTitle: 'Choose a date and arrival time',
      breedLabel: 'Breed or category',
      serviceLabel: 'Main service',
      priceLabel: 'Estimated price',
      chooseBreedFirst: 'Choose a breed or pet category first',
      noServiceForBreed: 'No service is currently available for this breed.',
      chooseDate: 'Please select a date',
      chooseTime: 'Please select an arrival time',
      chooseContact: 'Please fill in name, email, and phone',
      petRegistration: {
        legend: 'Pet details for booking records',
        intro:
          'These details are used for the salon’s private client and pet register and are not published on the website.',
        name: 'Pet name',
        species: 'Animal type',
        breed: 'Breed',
        age: 'Age or date of birth',
        sex: 'Sex',
        sexChoose: 'Not specified',
        female: 'Female',
        male: 'Male',
        tag: 'Tag number',
        speciesChoose: 'Choose animal type',
        auto: 'Detected automatically from the selected breed',
        dog: 'Dog',
        cat: 'Cat',
        smallAnimal: 'Small animal',
        rabbit: 'Rabbit',
        guineaPig: 'Guinea pig',
        other: 'Other',
      },
      choosePrivacy: 'Please confirm personal data processing consent',
      chooseAgb: 'Please confirm you have read the salon rules (AGB)',
      paymentRedirect: 'Redirecting to secure online payment…',
      paymentUnavailable: "Online deposits are currently unavailable. You can choose cash or card payment at the salon.",
      paymentSuccess: "Deposit received. The salon will review your request and separately confirm the date and time by email.",
      paymentChecking: "Checking deposit availability and booking status…",
      paymentVerificationRequired: "Complete the security check before continuing to payment.",
      paymentVerificationUnavailable: "The security check could not load. Please try again.",
      paymentOption: "Deposit through Stripe — {amount}",
      paymentContinue: "Continue to deposit of {amount}",
      paymentTerms: "The deposit is credited toward the final price. The salon confirms the appointment date and time.",
      paymentTermsLink: "Terms",
      paymentStatusTitle: "Payment and booking status",
      paymentRefresh: "Refresh status",
      paymentResume: "Continue payment",
      paymentConfirmed: "The salon has confirmed your appointment. A confirmation with the date and time is being sent to your email.",
      paymentAttention: "Deposit received, but your booking needs the salon’s review. We will contact you using the details you provided.",
      paymentCancelled: "Payment was not completed. You can continue using the same link; there is no need to create another request.",
      paymentPaused: "Payments are temporarily paused. If you have already paid, refresh the status shortly. Please do not submit another request.",
      paymentPending: "Waiting for Stripe to confirm payment. Please do not create another request; refresh the status shortly.",
      paymentExpired: "This payment link has expired. Open the form to create a new request.",
      paymentFailed: "Could not complete the online deposit. Check the status or try again.",
      paymentStatusError: "The status could not be checked right now. Refresh it later or contact the salon. You do not need to pay again.",
      dateInPast: 'Please choose a future date',
      fileType: 'Only JPG or PNG files are allowed',
      fileSize: 'File size must be up to 15 MB',
      fileUploadFailed: 'Photo upload failed. Try again or submit the booking without a file.',
      chooseFile: 'Choose file',
      noFileChosen: 'No file chosen',
      summaryTitle: 'Review your booking before sending',
      summaryConfirm: 'Confirm and send',
      summaryEdit: 'Edit details',
      labels: {
        service: 'Service',
        breed: 'Breed',
        servicePrice: 'Price',
        date: 'Date',
        time: 'Arrival time',
        name: 'Name',
        email: 'Email',
        phone: 'Phone',
        petName: 'Pet name',
        petSpecies: 'Animal type',
        petBreed: 'Pet breed',
        petAge: 'Age / date of birth',
        petSex: 'Pet sex',
        petTag: 'Tag number',
        payment: 'Payment',
        file: 'File',
        payNow: 'Pay now',
        payLater: 'Pay at salon',
        paySalonCash: 'Cash at the salon',
        paySalonCard: 'Card at the salon',
        payOnline: 'Online deposit (Stripe)',
        noFile: 'No file',
      },
      closeModal: 'Close dialog',
      datetimePickDate: 'Start by choosing a date in the calendar',
      datetimePickTime: 'Now pick a convenient arrival time',
      datetimeDateChosen: 'Date selected',
    },
    de: {
      weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
      services: [
        'Komplettpflege Hund',
        'Express-Fellwechsel',
        'Hygienepflege',
        'Katzenpflege',
        'SPA-Pflege',
        'Ihre Vorschläge',
      ],
      fallbackService: 'Ausgewählte Leistung',
      chooseService: 'Bitte wählen Sie eine Leistung',
      chooseBreed: 'Wählen Sie Rasse oder Tierkategorie',
      serviceStep: '1. Rasse und Leistung',
      datetimeStep: '2. Datum und Zeit',
      datetimeTitle: 'Datum und Ankunftszeit auswählen',
      breedLabel: 'Rasse oder Kategorie',
      serviceLabel: 'Hauptleistung',
      priceLabel: 'Richtpreis',
      chooseBreedFirst: 'Wählen Sie zuerst Rasse oder Tierkategorie',
      noServiceForBreed: 'Für diese Rasse ist derzeit keine passende Leistung verfügbar.',
      chooseDate: 'Bitte wählen Sie ein Datum',
      chooseTime: 'Bitte wählen Sie eine Ankunftszeit',
      chooseContact: 'Bitte füllen Sie Name, E-Mail und Telefon aus',
      petRegistration: {
        legend: 'Tierdaten für die Buchungsakte',
        intro:
          'Diese Angaben werden im geschützten Kunden- und Tierregister des Salons gespeichert und nicht auf der Website veröffentlicht.',
        name: 'Name des Tieres',
        species: 'Tierart',
        breed: 'Rasse',
        age: 'Alter oder Geburtsdatum',
        sex: 'Geschlecht',
        sexChoose: 'Nicht angegeben',
        female: 'Weiblich',
        male: 'Männlich',
        tag: 'Markennummer',
        speciesChoose: 'Tierart auswählen',
        auto: 'Wird automatisch aus der gewählten Rasse erkannt',
        dog: 'Hund',
        cat: 'Katze',
        smallAnimal: 'Kleines Tier',
        rabbit: 'Kaninchen',
        guineaPig: 'Meerschweinchen',
        other: 'Andere',
      },
      choosePrivacy: 'Bitte bestätigen Sie die Verarbeitung personenbezogener Daten',
      chooseAgb: 'Bitte bestätigen Sie die Salonregeln (AGB)',
      paymentRedirect: 'Weiterleitung zur sicheren Online-Zahlung…',
      paymentUnavailable: "Online-Anzahlungen sind derzeit nicht verfügbar. Sie können im Salon bar oder mit Karte bezahlen.",
      paymentSuccess: "Anzahlung erhalten. Der Salon prüft Ihre Anfrage und bestätigt Datum und Uhrzeit gesondert per E-Mail.",
      paymentChecking: "Verfügbarkeit der Anzahlung und Buchungsstatus werden geprüft…",
      paymentVerificationRequired: "Bitte schließen Sie die Sicherheitsprüfung ab, bevor Sie zur Zahlung weitergehen.",
      paymentVerificationUnavailable: "Die Sicherheitsprüfung konnte nicht geladen werden. Bitte versuchen Sie es erneut.",
      paymentOption: "Anzahlung über Stripe — {amount}",
      paymentContinue: "Weiter zur Anzahlung von {amount}",
      paymentTerms: "Die Anzahlung wird auf den Endpreis angerechnet. Der Salon bestätigt Datum und Uhrzeit.",
      paymentTermsLink: "AGB",
      paymentStatusTitle: "Zahlung und Buchungsstatus",
      paymentRefresh: "Status aktualisieren",
      paymentResume: "Zahlung fortsetzen",
      paymentConfirmed: "Der Salon hat Ihren Termin bestätigt. Die Bestätigung mit Datum und Uhrzeit wird an Ihre E-Mail-Adresse gesendet.",
      paymentAttention: "Anzahlung erhalten. Ihre Buchung muss vom Salon geprüft werden. Wir melden uns über Ihre angegebenen Kontaktdaten.",
      paymentCancelled: "Die Zahlung wurde nicht abgeschlossen. Sie können denselben Link weiterverwenden; eine neue Anfrage ist nicht nötig.",
      paymentPaused: "Zahlungen sind vorübergehend ausgesetzt. Wenn Sie bereits bezahlt haben, aktualisieren Sie bitte den Status etwas später. Stellen Sie keine neue Anfrage.",
      paymentPending: "Wir warten auf die Zahlungsbestätigung von Stripe. Bitte keine weitere Anfrage erstellen; aktualisieren Sie den Status in Kürze.",
      paymentExpired: "Dieser Zahlungslink ist abgelaufen. Öffnen Sie das Formular, um eine neue Anfrage zu stellen.",
      paymentFailed: "Die Online-Anzahlung konnte nicht abgeschlossen werden. Prüfen Sie den Status oder versuchen Sie es erneut.",
      paymentStatusError: "Der Status konnte gerade nicht geprüft werden. Aktualisieren Sie ihn später oder kontaktieren Sie den Salon. Bitte nicht erneut bezahlen.",
      dateInPast: 'Bitte wählen Sie ein zukünftiges Datum',
      fileType: 'Nur JPG- oder PNG-Dateien sind erlaubt',
      fileSize: 'Die Datei darf maximal 15 MB groß sein',
      fileUploadFailed: 'Foto-Upload fehlgeschlagen. Bitte erneut versuchen oder ohne Datei buchen.',
      chooseFile: 'Datei auswählen',
      noFileChosen: 'Keine Datei ausgewählt',
      summaryTitle: 'Bitte prüfen Sie Ihre Buchung vor dem Absenden',
      summaryConfirm: 'Bestätigen und senden',
      summaryEdit: 'Angaben ändern',
      labels: {
        service: 'Leistung',
        breed: 'Rasse',
        servicePrice: 'Preis',
        date: 'Datum',
        time: 'Ankunftszeit',
        name: 'Name',
        email: 'E-Mail',
        phone: 'Telefon',
        petName: 'Name des Tieres',
        petSpecies: 'Tierart',
        petBreed: 'Rasse des Tieres',
        petAge: 'Alter / Geburtsdatum',
        petSex: 'Geschlecht des Tieres',
        petTag: 'Markennummer',
        payment: 'Zahlung',
        file: 'Datei',
        payNow: 'Jetzt bezahlen',
        payLater: 'Zahlung im Salon',
        paySalonCash: 'Bar im Salon',
        paySalonCard: 'Karte im Salon',
        payOnline: 'Online-Anzahlung (Stripe)',
        noFile: 'Keine Datei',
      },
      closeModal: 'Dialog schließen',
      datetimePickDate: 'Wählen Sie zuerst ein Datum im Kalender',
      datetimePickTime: 'Wählen Sie nun eine passende Ankunftszeit',
      datetimeDateChosen: 'Datum gewählt',
    },
  };

  const bookingLocaleByLang = {
    ru: 'ru-RU',
    uk: 'uk-UA',
    en: 'en-GB',
    de: 'de-DE',
  };
  const bookingLocale = bookingLocaleByLang[pageLang] || bookingLocaleByLang.en;
  const bookingCopy = bookingCopyByLang[pageLang] || bookingCopyByLang.en;

  const bookingRiskCopyByLang = {
    ru: {
      clientTypeLabel: 'Статус клиента',
      clientTypePlaceholder: 'Выберите вариант',
      clientTypeNew: 'Первое посещение / новый клиент',
      clientTypeReturning: 'Постоянный клиент',
      coatLabel: 'Состояние шерсти',
      coatPlaceholder: 'Состояние шерсти',
      coatGood: 'Хорошее состояние',
      coatSlightMats: 'Есть небольшие колтуны',
      coatManyMats: 'Много колтунов',
      coatSevereMatting: 'Сильное сваливание шерсти',
      behaviourLabel: 'Поведение питомца',
      behaviourPlaceholder: 'Выберите поведение',
      behaviourCalm: 'Спокойный',
      behaviourRestless: 'Беспокойный',
      behaviourVeryRestless: 'Очень беспокойный',
      behaviourAggressive: 'Может проявлять агрессию',
      riskHint: 'Эти ответы помогают заложить безопасный резерв времени. Они не фиксируют окончательную цену.',
      duration: minutes => {
        const hours = Math.floor(minutes / 60);
        const remainder = minutes % 60;
        const value = hours ? `${hours} ч${remainder ? ` ${remainder} мин` : ''}` : `${remainder} мин`;
        return `Ориентировочная длительность процедуры — ${value}.`;
      },
      endingHint: 'Точное время окончания зависит от состояния шерсти, поведения и фактического объёма работы.',
      availabilityLoading: 'Проверяем безопасные окна записи…',
      availabilityFallback: 'Показываем консервативные окна с резервом. Финальное подтверждение выполняет салон.',
      noSafeSlots: 'На эту дату нет безопасных окон. Выберите другую дату или отправьте запрос в салон.',
      requestNote: 'Это запрос на запись. Время привода фиксируется после проверки салоном.',
      labels: {
        clientType: 'Статус клиента',
        coatCondition: 'Состояние шерсти',
        behaviour: 'Поведение',
        duration: 'Ориентировочная длительность',
        buffer: 'Внутренний резерв',
        bookingMode: 'Режим подтверждения',
      },
      requested: 'Запрос на подтверждение',
      chooseField: field => `Выберите: ${field}`,
    },
    uk: {
      clientTypeLabel: 'Статус клієнта',
      clientTypePlaceholder: 'Оберіть варіант',
      clientTypeNew: 'Перший візит / новий клієнт',
      clientTypeReturning: 'Постійний клієнт',
      coatLabel: 'Стан шерсті',
      coatPlaceholder: 'Оберіть стан шерсті',
      coatGood: 'Добрий стан',
      coatSlightMats: 'Є невеликі ковтуни',
      coatManyMats: 'Багато ковтунів',
      coatSevereMatting: 'Сильне звалювання шерсті',
      behaviourLabel: 'Поведінка улюбленця',
      behaviourPlaceholder: 'Оберіть поведінку',
      behaviourCalm: 'Спокійний',
      behaviourRestless: 'Неспокійний',
      behaviourVeryRestless: 'Дуже неспокійний',
      behaviourAggressive: 'Може проявляти агресію',
      riskHint: 'Ці відповіді допомагають закласти безпечний резерв часу. Вони не фіксують остаточну вартість.',
      duration: minutes => {
        const hours = Math.floor(minutes / 60);
        const remainder = minutes % 60;
        const value = hours ? `${hours} год${remainder ? ` ${remainder} хв` : ''}` : `${remainder} хв`;
        return `Орієнтовна тривалість процедури — ${value}.`;
      },
      endingHint: 'Точний час завершення залежить від стану шерсті, поведінки та фактичного обсягу роботи.',
      availabilityLoading: 'Перевіряємо безпечні вікна запису…',
      availabilityFallback: 'Показуємо консервативні вікна з резервом. Остаточне підтвердження виконує салон.',
      noSafeSlots: 'На цю дату немає безпечних вікон. Оберіть іншу дату або надішліть запит до салону.',
      requestNote: 'Це запит на запис. Час привезення фіксується після перевірки салоном.',
      labels: {
        clientType: 'Статус клієнта',
        coatCondition: 'Стан шерсті',
        behaviour: 'Поведінка',
        duration: 'Орієнтовна тривалість',
        buffer: 'Внутрішній резерв',
        bookingMode: 'Режим підтвердження',
      },
      requested: 'Запит на підтвердження',
      chooseField: field => `Оберіть: ${field}`,
    },
    en: {
      clientTypeLabel: 'Client status',
      clientTypePlaceholder: 'Choose an option',
      clientTypeNew: 'First visit / new client',
      clientTypeReturning: 'Returning client',
      coatLabel: 'Coat condition',
      coatPlaceholder: 'Choose coat condition',
      coatGood: 'Good condition',
      coatSlightMats: 'A few small mats',
      coatManyMats: 'Many mats',
      coatSevereMatting: 'Severe matting',
      behaviourLabel: 'Pet behaviour',
      behaviourPlaceholder: 'Choose behaviour',
      behaviourCalm: 'Calm',
      behaviourRestless: 'Restless',
      behaviourVeryRestless: 'Very restless',
      behaviourAggressive: 'May show aggression',
      riskHint: 'These answers help us reserve safer working time. They do not fix the final price.',
      duration: minutes => {
        const hours = Math.floor(minutes / 60);
        const remainder = minutes % 60;
        const value = hours ? `${hours}h${remainder ? ` ${remainder} min` : ''}` : `${remainder} min`;
        return `Estimated procedure duration — ${value}.`;
      },
      endingHint: 'The exact finish time depends on coat condition, behaviour and the actual work required.',
      availabilityLoading: 'Checking safe booking windows…',
      availabilityFallback: 'Showing conservative windows with reserve time. The salon confirms the final booking.',
      noSafeSlots: 'There are no safe windows on this date. Choose another date or send a request to the salon.',
      requestNote: 'This is a booking request. The arrival time is confirmed after the salon reviews it.',
      labels: {
        clientType: 'Client status',
        coatCondition: 'Coat condition',
        behaviour: 'Behaviour',
        duration: 'Estimated duration',
        buffer: 'Internal reserve',
        bookingMode: 'Confirmation mode',
      },
      requested: 'Request for confirmation',
      chooseField: field => `Please choose: ${field}`,
    },
    de: {
      clientTypeLabel: 'Kundenstatus',
      clientTypePlaceholder: 'Option auswählen',
      clientTypeNew: 'Erstbesuch / neuer Kunde',
      clientTypeReturning: 'Stammkunde',
      coatLabel: 'Fellzustand',
      coatPlaceholder: 'Fellzustand auswählen',
      coatGood: 'Guter Zustand',
      coatSlightMats: 'Einige kleine Verfilzungen',
      coatManyMats: 'Viele Verfilzungen',
      coatSevereMatting: 'Stark verfilztes Fell',
      behaviourLabel: 'Verhalten des Tieres',
      behaviourPlaceholder: 'Verhalten auswählen',
      behaviourCalm: 'Ruhig',
      behaviourRestless: 'Unruhig',
      behaviourVeryRestless: 'Sehr unruhig',
      behaviourAggressive: 'Kann aggressiv reagieren',
      riskHint: 'Diese Angaben helfen uns, sichere Reservezeit einzuplanen. Sie legen den Endpreis nicht fest.',
      duration: minutes => {
        const hours = Math.floor(minutes / 60);
        const remainder = minutes % 60;
        const value = hours ? `${hours} Std.${remainder ? ` ${remainder} Min.` : ''}` : `${remainder} Min.`;
        return `Voraussichtliche Dauer — ${value}`;
      },
      endingHint: 'Die genaue Endzeit hängt von Fellzustand, Verhalten und dem tatsächlichen Arbeitsaufwand ab.',
      availabilityLoading: 'Sichere Terminfenster werden geprüft…',
      availabilityFallback:
        'Konservative Zeitfenster mit Reserve werden angezeigt. Der Salon bestätigt den Termin endgültig.',
      noSafeSlots:
        'Für diesen Tag gibt es keine sicheren Zeitfenster. Bitte wählen Sie ein anderes Datum oder senden Sie eine Anfrage.',
      requestNote: 'Dies ist eine Terminanfrage. Die Ankunftszeit wird nach Prüfung durch den Salon bestätigt.',
      labels: {
        clientType: 'Kundenstatus',
        coatCondition: 'Fellzustand',
        behaviour: 'Verhalten',
        duration: 'Voraussichtliche Dauer',
        buffer: 'Interne Reserve',
        bookingMode: 'Bestätigungsmodus',
      },
      requested: 'Anfrage zur Bestätigung',
      chooseField: field => `Bitte wählen: ${field}`,
    },
  };
  const bookingRiskCopy = bookingRiskCopyByLang[pageLang] || bookingRiskCopyByLang.en;

  const priceConfiguratorCopyByLang = {
    ru: {
      kicker: 'Прайс-консультант',
      title: 'Подберите услугу, породу и ориентировочную стоимость',
      lead: 'Выберите формат ухода и породу или категорию питомца. Система покажет ориентировочную цену и краткое описание процедуры.',
      labels: {
        service: 'Услуга',
        option: 'Порода или категория',
        price: 'Ориентировочная цена',
        description: 'Описание',
        note: 'Важно',
        button: 'Записаться с этим вариантом',
        chooseService: 'Выберите услугу',
        chooseOption: 'Выберите породу или категорию',
        emptyTitle: 'Подберите подходящий вариант',
        emptyPrice: 'Стоимость появится после выбора услуги и породы.',
        tableService: 'Услуга / порода',
        tablePrice: 'Цена',
        mismatch: 'Для этой услуги выберите подходящую категорию питомца.',
      },
    },
    uk: {
      kicker: 'Прайс-консультант',
      title: 'Підберіть послугу, породу та орієнтовну вартість',
      lead: 'Оберіть формат догляду та породу або категорію улюбленця. Система покаже орієнтовну ціну й короткий опис процедури.',
      labels: {
        service: 'Послуга',
        option: 'Порода або категорія',
        price: 'Орієнтовна ціна',
        description: 'Опис',
        note: 'Важливо',
        button: 'Записатися з цим варіантом',
        chooseService: 'Оберіть послугу',
        chooseOption: 'Оберіть породу або категорію',
        emptyTitle: 'Підберіть відповідний варіант',
        emptyPrice: 'Вартість з’явиться після вибору послуги та породи.',
        tableService: 'Послуга / порода',
        tablePrice: 'Ціна',
        mismatch: 'Для цієї послуги оберіть відповідну категорію улюбленця.',
      },
    },
    en: {
      kicker: 'Price assistant',
      title: 'Choose a service, breed and estimated price',
      lead: 'Select the care format and your pet’s breed or category. The page will show an estimated price and a short description of the treatment.',
      labels: {
        service: 'Service',
        option: 'Breed or category',
        price: 'Estimated price',
        description: 'Description',
        note: 'Important',
        button: 'Book this option',
        chooseService: 'Choose a service',
        chooseOption: 'Choose a breed or category',
        emptyTitle: 'Find the right option',
        emptyPrice: 'The price will appear after you choose a service and breed.',
        tableService: 'Service / breed',
        tablePrice: 'Price',
        mismatch: 'Please choose a pet category that matches this service.',
      },
    },
    de: {
      kicker: 'Preisberater',
      title: 'Leistung, Rasse und Richtpreis auswählen',
      lead: 'Wählen Sie die Pflegeart sowie Rasse oder Kategorie Ihres Tieres. Danach sehen Sie einen Richtpreis und eine kurze Leistungsbeschreibung.',
      labels: {
        service: 'Leistung',
        option: 'Rasse oder Kategorie',
        price: 'Richtpreis',
        description: 'Beschreibung',
        note: 'Wichtig',
        button: 'Diesen Termin anfragen',
        chooseService: 'Leistung wählen',
        chooseOption: 'Rasse oder Kategorie wählen',
        emptyTitle: 'Passende Variante auswählen',
        emptyPrice: 'Der Preis erscheint nach Auswahl von Leistung und Rasse.',
        tableService: 'Leistung / Rasse',
        tablePrice: 'Preis',
        mismatch: 'Bitte wählen Sie eine passende Tierkategorie für diese Leistung.',
      },
    },
  };
  const priceUiCopy = priceConfiguratorCopyByLang[pageLang] || priceConfiguratorCopyByLang.en;
  const priceCatalog = window.PriceCatalog?.build?.(pageLang) || window.PriceCatalog?.build?.('en');
  const setCurrencyText = (element, value) => {
    if (window.NikaCurrency?.setText) {
      window.NikaCurrency.setText(element, value);
      return;
    }
    if (element) element.textContent = value || '';
  };
  const priceCopy = {
    ...priceUiCopy,
    services: priceCatalog?.services || [],
    breedGroups: priceCatalog?.breedGroups || {},
    breedValue: priceCatalog?.breedValue,
    findBreed: priceCatalog?.findBreed,
    resolveQuote: priceCatalog?.resolveQuote,
  };
  const bookingCatalog = window.PriceBookingCatalog?.build?.(pageLang) || null;

  const injectHiddenValue = (form, name, value) => {
    let field = form.querySelector(`input[name="${name}"]`);

    if (!field) {
      field = document.createElement('input');
      field.type = 'hidden';
      field.name = name;
      form.prepend(field);
    }

    field.value = value;
  };

  const formCopy = {
    bookingEmailHint: {
      ru: 'Проверьте папку «Входящие». Если письмо по вашей заявке не пришло в течение нескольких минут, загляните в папку «Спам». Если оно оказалось там, отметьте его как «Не спам» и добавьте info@hundesalon-nika.com в контакты или список доверенных отправителей. Это поможет получать наши следующие письма во «Входящие».',
      uk: 'Перевірте папку «Вхідні». Якщо лист щодо вашої заявки не надійшов протягом кількох хвилин, загляньте до папки «Спам». Якщо він опинився там, позначте його як «Не спам» і додайте info@hundesalon-nika.com до контактів або списку довірених відправників. Це допоможе отримувати наші наступні листи у «Вхідні».',
      en: 'Please check your inbox. If the email about your booking request has not arrived within a few minutes, check your spam or junk folder too. If you find it there, mark it as “Not spam” and add info@hundesalon-nika.com to your contacts or safe senders list. This helps future emails from us reach your inbox.',
      de: 'Bitte prüfen Sie Ihren Posteingang. Falls die E-Mail zu Ihrer Buchungsanfrage nach einigen Minuten noch nicht da ist, sehen Sie bitte auch im Spam-Ordner nach. Falls sie dort liegt, markieren Sie sie als „Kein Spam“ und fügen Sie info@hundesalon-nika.com Ihren Kontakten oder der Liste sicherer Absender hinzu. So helfen Sie dabei, dass unsere nächsten E-Mails im Posteingang ankommen.',
    },
    success: {
      ru: 'Сообщение отправлено! Мы свяжемся с вами в ближайшее время.',
      uk: "Повідомлення надіслано! Ми зв'яжемося з вами найближчим часом.",
      en: 'Message sent! We will get back to you soon.',
      de: 'Ihre Nachricht wurde gesendet! Wir melden uns in Kürze.',
    },
    error: {
      ru: 'Ошибка при отправке. Пожалуйста, позвоните нам по телефону.',
      uk: 'Помилка надсилання. Будь ласка, зателефонуйте нам.',
      en: 'Failed to send. Please contact us by phone.',
      de: 'Senden fehlgeschlagen. Bitte kontaktieren Sie uns telefonisch.',
    },
    sending: {
      ru: 'Отправляю...',
      uk: 'Надсилаю...',
      en: 'Sending...',
      de: 'Wird gesendet...',
    },
    localFunctionsRequired: {
      ru: url =>
        `Данные не сохранены: локальный сервер не поддерживает отправку форм. Запустите npm run dev:cf и откройте ${url}. Для сохранения также требуется настроенное серверное хранилище.`,
      uk: url =>
        `Дані не збережено: локальний сервер не підтримує надсилання форм. Запустіть npm run dev:cf і відкрийте ${url}. Для збереження також потрібне налаштоване серверне сховище.`,
      en: url =>
        `Data was not saved: this local server cannot process forms. Run npm run dev:cf and open ${url}. Saving also requires configured server storage.`,
      de: url =>
        `Daten wurden nicht gespeichert: Dieser lokale Server kann keine Formulare verarbeiten. Starten Sie npm run dev:cf und öffnen Sie ${url}. Zum Speichern muss auch der Serverspeicher eingerichtet sein.`,
    },
  };

  const LOCAL_SENDMAIL_PROBE_TIMEOUT_MS = 4500;

  const isPrivateLanHost = hostname =>
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(String(hostname || '').trim());

  const getLocalCloudflareSendmailUrl = () => {
    const { protocol, hostname, port } = window.location;
    const isLocalStaticHost =
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || isPrivateLanHost(hostname);
    const isStaticPreviewPort = ['5500', '5501', '5502', '5503', '5504'].includes(port);

    if (!isLocalStaticHost || !isStaticPreviewPort) {
      return '';
    }

    return `${protocol}//${hostname}:8788/sendmail`;
  };

  const getLocalCloudflarePageUrl = () => {
    const sendmailUrl = getLocalCloudflareSendmailUrl();
    if (!sendmailUrl) return '';

    const url = new URL(sendmailUrl);
    url.pathname = window.location.pathname;
    url.search = '';
    return url.toString();
  };

  const getSendmailEndpoints = () => {
    const endpoints = ['/sendmail'];
    const localCloudflareUrl = getLocalCloudflareSendmailUrl();

    if (localCloudflareUrl) {
      endpoints.push(localCloudflareUrl);
    }

    return endpoints;
  };

  const messageDraftCopy = {
    title: {
      ru: 'Помощник для текста',
      uk: 'Помічник для тексту',
      en: 'Text helper',
      de: 'Texthilfe',
    },
    button: {
      ru: 'Подготовить черновик',
      uk: 'Підготувати чернетку',
      en: 'Prepare draft',
      de: 'Entwurf vorbereiten',
    },
    loading: {
      ru: 'Готовлю черновик...',
      uk: 'Готую чернетку...',
      en: 'Preparing draft...',
      de: 'Entwurf wird erstellt...',
    },
    done: {
      ru: 'Черновик добавлен в поле сообщения.',
      uk: 'Чернетку додано до поля повідомлення.',
      en: 'Draft added to the message field.',
      de: 'Entwurf wurde in das Nachrichtenfeld eingefügt.',
    },
    failed: {
      ru: 'Не удалось создать черновик. Попробуйте снова чуть позже.',
      uk: 'Не вдалося створити чернетку. Спробуйте трохи пізніше.',
      en: 'Could not create draft. Please try again shortly.',
      de: 'Entwurf konnte nicht erstellt werden. Bitte versuchen Sie es erneut.',
    },
    localDevHint: {
      ru: 'Локальный запуск: откройте сайт через http://127.0.0.1:8788 (npm run dev:cf).',
      uk: 'Локальний запуск: відкрийте сайт через http://127.0.0.1:8788 (npm run dev:cf).',
      en: 'Local run: open the site via http://127.0.0.1:8788 (npm run dev:cf).',
      de: 'Lokaler Start: Bitte Seite uber http://127.0.0.1:8788 offnen (npm run dev:cf).',
    },
    apiKeyMissing: {
      ru: 'Сервис черновиков сейчас недоступен в локальном режиме.',
      uk: 'Сервіс чернеток зараз недоступний у локальному режимі.',
      en: 'Draft service is temporarily unavailable in local mode.',
      de: 'Der Entwurfsdienst ist lokal vorubergehend nicht verfugbar.',
    },
    authFailed: {
      ru: 'Сервис черновиков временно недоступен из-за ошибки авторизации.',
      uk: 'Сервіс чернеток тимчасово недоступний через помилку авторизації.',
      en: 'Draft service is temporarily unavailable due to authorization issues.',
      de: 'Der Entwurfsdienst ist vorübergehend wegen eines Autorisierungsfehlers nicht verfügbar.',
    },
  };

  const normalizeDraftMessage = value => {
    if (typeof value === 'string') return value.trim();
    if (Array.isArray(value)) {
      const joined = value
        .map(part => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof part.text === 'string') return part.text;
          return '';
        })
        .join('\n');
      return joined.trim();
    }
    return '';
  };

  const submitSendmailForm = async (form, submitBtn) => {
    if (form.dataset?.sendmailPending === 'true') return false;
    if (form.dataset) form.dataset.sendmailPending = 'true';
    const originalText = submitBtn?.textContent ?? '';

    form.querySelectorAll('.form-status').forEach(el => el.remove());

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = formCopy.sending[pageLang] ?? formCopy.sending.de;
    }

    const statusEl = document.createElement('p');
    statusEl.className = 'form-status';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    statusEl.setAttribute('tabindex', '-1');

    let shouldShowLocalFunctionHint = false;
    let lastResult = null;

    try {
      for (const endpoint of getSendmailEndpoints()) {
        let response;
        // A delivery may already be committed while Pages finishes notifications.
        // Only the local static-server probe may use a short deadline.
        const isLocalStaticProbe = endpoint === '/sendmail' && Boolean(getLocalCloudflareSendmailUrl());
        const controller = isLocalStaticProbe ? new window.AbortController() : null;
        const timeoutId = controller
          ? window.setTimeout(() => controller.abort(), LOCAL_SENDMAIL_PROBE_TIMEOUT_MS)
          : null;

        try {
          const requestData = new FormData(form);
          requestData.delete('pet_photo');
          // Add Turnstile token if present
          const turnstileWidget = form.querySelector?.('.turnstile-widget');
          if (turnstileWidget && turnstileWidget.dataset.turnstileToken) {
            requestData.append('cf-turnstile-response', turnstileWidget.dataset.turnstileToken);
          }
          response = await fetch(endpoint, {
            method: 'POST',
            body: requestData,
            headers: { Accept: 'application/json' },
            ...(controller ? { signal: controller.signal } : {}),
          });
        } catch (error) {
          lastResult = { success: false, status: 0, error };
          shouldShowLocalFunctionHint = Boolean(getLocalCloudflareSendmailUrl());
          break;
        } finally {
          window.clearTimeout(timeoutId);
        }

        const result = await response.json().catch(() => ({ success: false }));
        lastResult = { ...result, status: response.status };

        if (response.ok && result.success) {
          statusEl.classList.add('form-status--success');
          statusEl.textContent = result.message || (formCopy.success[pageLang] ?? formCopy.success.de);
          if (form.id === 'booking-form') {
            statusEl.textContent += ` ${formCopy.bookingEmailHint[pageLang] ?? formCopy.bookingEmailHint.de}`;
          }
          try {
            window.hundesalonTrackConversion?.({ currency: 'EUR' });
          } catch {
            /* ignore analytics errors */
          }
          const successData = new FormData(form);
          successData.delete('pet_photo');
          const successValues = Object.fromEntries(successData.entries());
          form.reset();
          form.querySelector('select[name="inquiry_type"]')?.dispatchEvent(new Event('site-select:refresh'));
          form.dispatchEvent(
            new CustomEvent('sendmail:success', {
              bubbles: true,
              detail: { values: successValues, message: statusEl.textContent, response: result },
            })
          );
          try {
            window.hundesalonTrackAdsConversion?.();
          } catch {
            /* non-blocking */
          }
          break;
        }

        if ([404, 405, 501].includes(response.status) && isLocalStaticProbe) {
          shouldShowLocalFunctionHint = Boolean(getLocalCloudflareSendmailUrl());
          continue;
        }
        break;
      }
    } catch {
      lastResult = { success: false };
    } finally {
      if (form.dataset) delete form.dataset.sendmailPending;
      if (!statusEl.classList.contains('form-status--success')) {
        const localCloudflarePageUrl = getLocalCloudflarePageUrl();
        statusEl.classList.add('form-status--error');
        statusEl.textContent =
          shouldShowLocalFunctionHint && localCloudflarePageUrl
            ? (formCopy.localFunctionsRequired[pageLang] ?? formCopy.localFunctionsRequired.de)(localCloudflarePageUrl)
            : lastResult?.message || (formCopy.error[pageLang] ?? formCopy.error.de);
      }

      form.appendChild(statusEl);
      window.requestAnimationFrame(() => statusEl.focus({ preventScroll: true }));

      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    }

    return statusEl.classList.contains('form-status--success');
  };

  const initSendmailForms = () => {
    const forms = document.querySelectorAll('form[action$="/sendmail"]');
    if (!forms.length) return;

    forms.forEach(form => {
      const ensureHiddenField = (name, value) => {
        let field = form.querySelector(`input[name="${name}"]`);
        if (!field) {
          field = document.createElement('input');
          field.type = 'hidden';
          field.name = name;
          form.appendChild(field);
        }
        field.value = value;
      };
      const ensureBookingPetRegistrationFields = () => {
        if (form.dataset.bookingPetRegistration === 'true') return;

        const copy = bookingCopy.petRegistration;
        if (!copy) return;

        const hasBookingCatalog = Boolean(bookingCatalog);
        const speciesFieldMarkup = hasBookingCatalog
          ? '<input type="hidden" name="pet_species" data-booking-pet-species />'
          : `
            <label class="booking-field-label">
              <span>${copy.species}</span>
              <select name="pet_species" required>
                <option value="">${copy.speciesChoose}</option>
                <option value="dog">${copy.dog}</option>
                <option value="cat">${copy.cat}</option>
                <option value="small_animal">${copy.smallAnimal}</option>
                <option value="rabbit">${copy.rabbit}</option>
                <option value="guinea_pig">${copy.guineaPig}</option>
                <option value="other">${copy.other}</option>
              </select>
            </label>`;
        const breedFieldMarkup = hasBookingCatalog
          ? `
            <label class="booking-field-label booking-field-label--auto">
              <span>${copy.breed}</span>
              <input type="text" name="pet_breed" data-booking-pet-breed autocomplete="off" required readonly aria-readonly="true" />
              <small class="client-registration-form__required-hint">${copy.auto}</small>
            </label>`
          : `
            <label class="booking-field-label">
              <span>${copy.breed}</span>
              <input type="text" name="pet_breed" autocomplete="off" required />
            </label>`;

        const fieldset = document.createElement('fieldset');
        fieldset.className = 'booking-pet-registration client-registration-form__fieldset';
        fieldset.dataset.bookingPetRegistration = 'true';
        fieldset.innerHTML = `
          <legend>${copy.legend}</legend>
          <p class="booking-pet-registration__intro">${copy.intro}</p>
          <div class="client-registration-form__grid">
            <label class="booking-field-label">
              <span>${copy.name}</span>
              <input type="text" name="pet_name" autocomplete="off" required />
            </label>
            ${speciesFieldMarkup}
            ${breedFieldMarkup}
            <label class="booking-field-label">
              <span>${copy.age}</span>
              <input type="text" name="pet_age" autocomplete="off" />
            </label>
            <label class="booking-field-label">
              <span>${copy.sex}</span>
              <select name="pet_sex">
                <option value="">${copy.sexChoose}</option>
                <option value="female">${copy.female}</option>
                <option value="male">${copy.male}</option>
              </select>
            </label>
            <label class="booking-field-label">
              <span>${copy.tag}</span>
              <input type="text" name="pet_tag_number" inputmode="text" maxlength="60" />
            </label>
          </div>
        `;

        const messageField = form.querySelector('textarea[name="message"]');
        const messageGroup = messageField?.closest('.form-group, .client-registration-form__notes');
        if (messageGroup) {
          messageGroup.before(fieldset);
        } else {
          form.prepend(fieldset);
        }

        fieldset.querySelectorAll('select').forEach(select => window.refreshSiteSelect?.(select));
        form.dataset.bookingPetRegistration = 'true';
      };
      ensureHiddenField('lang', pageLang);
      ensureHiddenField('source', window.location.pathname);
      ensureHiddenField('source_form', form.id || form.getAttribute('name') || 'sendmail');
      if (form.id === 'booking-form') {
        ensureHiddenField('client_registration_id', '');
        ensureBookingPetRegistrationFields();
        return;
      }

      const isBookingForm =
        form.querySelector('input[name="service"][type="hidden"]') &&
        form.querySelector('input[name="date"][type="hidden"]') &&
        form.querySelector('input[name="time"][type="hidden"]');
      const isFeedbackForm =
        !isBookingForm &&
        (form.closest('.complaint-form') !== null || form.querySelector('select[name="subject"]') !== null);
      const declaredFormType = form.dataset.formType || form.querySelector('input[name="form_type"]')?.value || '';
      const formType = isBookingForm
        ? 'booking'
        : isFeedbackForm
          ? 'feedback'
          : declaredFormType === 'client_registration'
            ? 'client_registration'
            : 'contact';
      const messageField = form.querySelector('textarea[name="message"]');

      injectHiddenValue(form, 'lang', pageLang);
      injectHiddenValue(form, 'form_type', formType);

      if (formType === 'contact') {
        form.querySelector('input[name="name"]')?.setAttribute('required', '');
        form.querySelector('input[name="email"]')?.setAttribute('required', '');
        messageField?.setAttribute('required', '');
      }

      if (formType === 'feedback') {
        messageField?.setAttribute('required', '');
        form.querySelector('input[name="name"]')?.removeAttribute('required');
        form.querySelector('input[name="email"]')?.removeAttribute('required');
      }

      form.addEventListener('submit', async event => {
        event.preventDefault();
        const submitBtn = form.querySelector('[type="submit"]');
        if ((formType === 'booking' || formType === 'client_registration') &&
            !allowBookingStage(await readBookingAvailability(), 'submit', submitBtn)) return;
        await submitSendmailForm(form, submitBtn);
      });
    });
  };

  const initMessageDraftTools = () => {
    const resolveDraftEndpoints = () => {
      const port = window.location.port;

      if (port === '8788') {
        return ['/message-draft'];
      }

      return ['/message-draft', '/functions/message-draft'];
    };

    const requestMessageDraft = async requestBody => {
      let lastError = null;

      for (const endpoint of resolveDraftEndpoints()) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(requestBody),
          });

          if (!response.ok) {
            await response.text();
            if (response.status === 503) {
              throw new Error('DRAFT_SERVICE_UNCONFIGURED');
            }

            const error = new Error(`Draft request failed with status ${response.status} on ${endpoint}`);
            // Retry with next endpoint for infra-like failures.
            if (response.status === 404 || response.status === 405 || response.status >= 500) {
              lastError = error;
              continue;
            }
            throw error;
          }

          return await response.json();
        } catch (error) {
          lastError = error;
        }
      }

      const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const isStaticPreview = window.location.port === '5502';
      if (isLocalHost && isStaticPreview) {
        throw new Error('LOCAL_CF_DEV_REQUIRED');
      }

      throw lastError || new Error('Draft endpoints are unavailable');
    };

    const forms = document.querySelectorAll('form[action$="/sendmail"]');
    if (!forms.length) return;

    forms.forEach(form => {
      if (form.dataset.disableDraft === 'true') return;
      if (form.id === 'booking-form' && document.documentElement.dataset.previewLocalBooking === 'true') return;
      const messageField = form.querySelector('textarea[name="message"]');
      if (!messageField) return;
      if (form.dataset.messageDraftReady === 'true') return;
      form.dataset.messageDraftReady = 'true';

      const tools = document.createElement('div');
      tools.className = 'message-draft-tools';

      const title = document.createElement('span');
      title.className = 'message-draft-title';
      title.textContent = messageDraftCopy.title[pageLang] ?? messageDraftCopy.title.de;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'message-draft-btn';
      button.textContent = messageDraftCopy.button[pageLang] ?? messageDraftCopy.button.de;

      const status = document.createElement('p');
      status.className = 'message-draft-status';

      tools.appendChild(title);
      tools.appendChild(button);
      const contactMessage = messageField.closest('.contact-message');
      let revision = 0;
      if (contactMessage) {
        status.setAttribute('role', 'status');
        contactMessage.append(tools, status);
        const discardDraft = () => {
          revision += 1;
          status.className = 'message-draft-status';
          status.textContent = '';
        };
        messageField.addEventListener('input', discardDraft);
        form.addEventListener('reset', discardDraft);
      } else {
        messageField.insertAdjacentElement('beforebegin', tools);
        messageField.insertAdjacentElement('afterend', status);
      }

      button.addEventListener('click', async () => {
        const formType = form.querySelector('input[name="form_type"]')?.value || 'contact';
        const name = form.querySelector('input[name="name"]')?.value?.trim() || '';
        const service = form.querySelector('input[name="service"]')?.value?.trim() || '';
        const requestedRevision = revision;
        const original = messageField.value;
        const existingText = original.trim();
        const obsolete = () => contactMessage && (revision !== requestedRevision || messageField.value !== original);

        status.className = 'message-draft-status message-draft-status--loading';
        status.textContent = messageDraftCopy.loading[pageLang] ?? messageDraftCopy.loading.de;
        button.disabled = true;

        try {
          const payload = await requestMessageDraft({
            draft: {
              language: pageLang,
              formType,
              name,
              service,
              existingMessage: existingText,
            },
          });

          if (obsolete()) return;
          const draftText = normalizeDraftMessage(payload?.choices?.[0]?.message?.content);
          if (!draftText || (contactMessage && messageField.maxLength > 0 && draftText.length > messageField.maxLength)) {
            throw new Error('Draft response is empty');
          }

          messageField.value = draftText;
          status.className = 'message-draft-status message-draft-status--success';
          status.textContent = messageDraftCopy.done[pageLang] ?? messageDraftCopy.done.de;
        } catch (error) {
          if (obsolete()) return;
          status.className = 'message-draft-status message-draft-status--error';
          status.textContent =
            error?.message === 'LOCAL_CF_DEV_REQUIRED'
              ? (messageDraftCopy.localDevHint[pageLang] ?? messageDraftCopy.localDevHint.de)
              : error?.message === 'DRAFT_SERVICE_UNCONFIGURED'
                ? (messageDraftCopy.apiKeyMissing[pageLang] ?? messageDraftCopy.apiKeyMissing.de)
                : error?.message === 'SERVICE_GATEWAY_AUTH_FAILED'
                  ? (messageDraftCopy.authFailed[pageLang] ?? messageDraftCopy.authFailed.de)
                  : (messageDraftCopy.failed[pageLang] ?? messageDraftCopy.failed.de);
        } finally {
          button.disabled = false;
        }
      });
    });
  };

  const resolveHashTarget = hashHref => {
    if (!hashHref || hashHref === '#') return null;
    const rawId = hashHref.startsWith('#') ? hashHref.slice(1) : hashHref;
    if (!rawId || !/^[A-Za-z][\w-]*$/.test(rawId)) {
      return null;
    }
    return document.getElementById(rawId);
  };

  const initSmoothHashLinks = () => {
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
      const targetId = anchor.getAttribute('href');
      if (!targetId || targetId === '#') return;

      anchor.addEventListener('click', event => {
        const target = resolveHashTarget(targetId);
        if (!target) return;

        event.preventDefault();

        const isContactForm = target.id === 'contact-form';
        const reduceMotion = isContactForm && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({
          behavior: reduceMotion ? 'instant' : 'smooth',
          block: 'start',
          inline: 'nearest',
        });

        if (isContactForm) target.focus({ preventScroll: true });

        if (scrollRoot) {
          window.requestAnimationFrame(() => {
            scrollRoot.dispatchEvent(new Event('scroll'));
          });
        }
      });
    });
  };

  const initBookingTurnstile = (form, { copy, showValidationMessage }) => {
    const sitekey = form.dataset.bookingTurnstileSitekey;
    let widget = null;
    let widgetId = null;
    let pending = null;
    const onlineSelected = () => form.querySelector('input[name="payment_choice"]:checked')?.value === 'online';
    const responseInputs = () => form.querySelectorAll('input[name="cf-turnstile-response"]');
    const clearToken = disabled => {
      const holder = widget || form.querySelector('.turnstile-widget');
      if (holder) delete holder.dataset.turnstileToken;
      responseInputs().forEach(input => {
        input.value = '';
        input.disabled = disabled;
      });
    };
    const reset = () => {
      const disabled = Boolean(sitekey) && !onlineSelected();
      clearToken(disabled);
      if (widget || form.querySelector('.turnstile-widget')) {
        try {
          window.turnstile?.reset?.(widgetId === null ? undefined : widgetId);
        } catch {
          /* Widget may not be ready. */
        }
      }
      clearToken(disabled);
    };
    if (!sitekey) return { verify: async () => true, reset };

    const ensure = () => {
      if (widget) {
        widget.hidden = false;
        widget.style.display = '';
        responseInputs().forEach(input => {
          input.disabled = false;
        });
      }
      if (pending) return pending;
      if (widgetId !== null) return Promise.resolve();
      if (!widget) {
        widget = document.createElement('div');
        widget.className = 'turnstile-widget';
        widget.tabIndex = -1;
        widget.setAttribute('aria-label', copy.paymentVerificationRequired);
        form.querySelector('.booking-payment-fieldset').after(widget);
      }
      widget.hidden = false;
      widget.style.display = '';
      pending = (async () => {
        if (!window.turnstile?.render) {
          await new Promise((resolve, reject) => {
            let script = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
            const created = !script;
            if (!script) {
              script = document.createElement('script');
              script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
              script.async = true;
              script.defer = true;
            }
            const finish = callback => {
              window.clearTimeout(timeout);
              script.removeEventListener('load', loaded);
              script.removeEventListener('error', failed);
              callback();
            };
            const loaded = () => finish(resolve);
            const failed = () =>
              finish(() => {
                if (created) script.remove();
                reject(new Error(copy.paymentVerificationUnavailable));
              });
            const timeout = window.setTimeout(failed, 12000);
            script.addEventListener('load', loaded, { once: true });
            script.addEventListener('error', failed, { once: true });
            if (created) document.head.append(script);
          });
        }
        if (!window.turnstile?.render) throw new Error(copy.paymentVerificationUnavailable);
        widgetId = window.turnstile.render(widget, {
          sitekey,
          callback: token => {
            if (onlineSelected()) {
              widget.dataset.turnstileToken = token;
              responseInputs().forEach(input => {
                input.disabled = false;
              });
            } else clearToken(true);
          },
          'expired-callback': () => clearToken(!onlineSelected()),
          'error-callback': () => clearToken(!onlineSelected()),
        });
      })().finally(() => {
        pending = null;
      });
      return pending;
    };
    form.addEventListener('change', event => {
      if (event.target.name !== 'payment_choice') return;
      if (onlineSelected()) {
        if (widgetId !== null && !widget?.dataset.turnstileToken) reset();
        void ensure().catch(() => showValidationMessage(copy.paymentVerificationUnavailable, widget));
      } else if (widget) {
        widget.hidden = true;
        widget.style.display = 'none';
        reset();
      } else clearToken(true);
    });
    return {
      reset,
      verify: async () => {
        if (!onlineSelected()) return true;
        try {
          await ensure();
        } catch {
          showValidationMessage(copy.paymentVerificationUnavailable, widget);
          return false;
        }
        if (!onlineSelected()) return false;
        if (!widget.dataset.turnstileToken) {
          showValidationMessage(copy.paymentVerificationRequired, widget);
          return false;
        }
        return true;
      },
    };
  };

  const initBookingPayments = (form, { modal, showValidationMessage, resetSummaryConfirmation, returnMount, onCheckout, onPaid }) => {
    const copy = bookingCopy;
    const verification = form && initBookingTurnstile(form, { copy, showValidationMessage });
    const storageKey = 'hundesalon_nika_checkout_v1';
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
    const paymentFieldset = form?.querySelector('.booking-payment-fieldset');
    const paymentHint = paymentFieldset?.querySelector('.booking-payment-hint');
    let onlineOption = paymentFieldset?.querySelector('[data-booking-online-option]');
    let enabled = false;
    let depositLabel = '';
    let attempt = null;
    let pollTimer = null;
    let statusPending = false;
    let statusAttempts = 0;
    let resumeCredentials = null;
    let cancelledReturn = false;
    let statusPanel = null;
    let statusMessage = null;
    let refreshButton = null;
    let retryCheckoutButton = null;

    const validCredentials = value =>
      value && uuidPattern.test(value.orderId || '') && tokenPattern.test(value.statusToken || '');
    const saveCredentials = value => {
      try {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify({ orderId: value.orderId, statusToken: value.statusToken, createdAt: Date.now() })
        );
      } catch {
        /* Storage may be unavailable. The return URL still carries recovery credentials. */
      }
    };
    const readCredentials = () => {
      try {
        const value = JSON.parse(window.sessionStorage.getItem(storageKey) || 'null');
        return validCredentials(value) && Date.now() - value.createdAt < 24 * 60 * 60 * 1000 ? value : null;
      } catch {
        return null;
      }
    };
    const safeCheckoutUrl = value => {
      try {
        const url = new URL(value);
        return url.origin === 'https://checkout.stripe.com' && !url.username && !url.password
          ? url.href
          : '';
      } catch {
        return '';
      }
    };
    const requestCheckout = async payload => {
      const response = await fetch('/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || copy.paymentFailed);
      const checkoutUrl = safeCheckoutUrl(result.url);
      if (
        !checkoutUrl ||
        !validCredentials(result) ||
        result.orderId !== payload.request_id ||
        result.statusToken !== payload.statusToken
      ) {
        throw new Error(copy.paymentFailed);
      }
      saveCredentials(result);
      if (!payload.resume) onCheckout?.(result.orderId);
      window.location.assign(checkoutUrl);
    };
    const newAttempt = () => {
      const bytes = new Uint8Array(32);
      window.crypto.getRandomValues(bytes);
      const token = window
        .btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
      const idBytes = new Uint8Array(16);
      window.crypto.getRandomValues(idBytes);
      idBytes[6] = (idBytes[6] & 15) | 64;
      idBytes[8] = (idBytes[8] & 63) | 128;
      const hex = Array.from(idBytes, value => value.toString(16).padStart(2, '0')).join('');
      return {
        orderId: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
        statusToken: token,
      };
    };

    if (paymentFieldset && !onlineOption) {
      onlineOption = document.createElement('label');
      onlineOption.className = 'booking-check-label';
      onlineOption.dataset.bookingOnlineOption = '';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'payment_choice';
      input.value = 'online';
      input.disabled = true;
      const label = document.createElement('span');
      label.dataset.bookingOnlineLabel = '';
      onlineOption.append(input, label);
      paymentFieldset.insertBefore(onlineOption, paymentHint || null);
    }
    if (onlineOption) {
      onlineOption.hidden = true;
      onlineOption.style.display = 'none';
    }
    let hintText = paymentHint?.querySelector('[data-booking-payment-note]');
    if (paymentHint) {
      const termsLink = paymentHint.querySelector('a');
      if (!hintText) {
        hintText = document.createElement('span');
        hintText.dataset.bookingPaymentNote = '';
      }
      paymentHint.replaceChildren(hintText);
      if (termsLink) {
        termsLink.textContent = copy.paymentTermsLink;
        paymentHint.append(' ', termsLink, '.');
      }
    }
    if (hintText) hintText.textContent = copy.paymentChecking;
    const configuration = form && (async () => {
      try {
        const response = await fetch('/payment', {
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const result = await response.json();
        enabled =
          response.ok &&
          result.success === true &&
          result.onlineEnabled === true &&
          Number.isSafeInteger(result.amountCents) &&
          result.amountCents > 0 &&
          result.currency === 'eur';
        if (enabled)
          depositLabel = new Intl.NumberFormat(bookingLocale, { style: 'currency', currency: 'EUR' }).format(
            result.amountCents / 100
          );
      } catch {
        enabled = false;
      }
      if (onlineOption) {
        onlineOption.hidden = !enabled;
        onlineOption.style.display = enabled ? '' : 'none';
        const input = onlineOption.querySelector('input');
        if (input) input.disabled = !enabled;
        const label = onlineOption.querySelector('[data-booking-online-label]') || onlineOption.querySelector('span');
        if (label) label.textContent = copy.paymentOption.replace('{amount}', depositLabel);
      }
      if (hintText) hintText.textContent = enabled ? copy.paymentTerms : copy.paymentUnavailable;
    })();

    const ensureStatusPanel = () => {
      if (statusPanel) return;
      statusPanel = document.createElement('section');
      statusPanel.className = 'info-card booking-container booking-payment-status';
      statusPanel.dataset.bookingPaymentStatus = '';
      statusPanel.setAttribute('aria-labelledby', 'booking-payment-status-title');
      statusPanel.tabIndex = -1;
      const title = document.createElement('h2');
      title.id = 'booking-payment-status-title';
      title.textContent = copy.paymentStatusTitle;
      statusMessage = document.createElement('p');
      statusMessage.setAttribute('role', 'status');
      statusMessage.setAttribute('aria-live', 'polite');
      const actions = document.createElement('div');
      actions.className = 'booking-actions';
      refreshButton = document.createElement('button');
      refreshButton.type = 'button';
      refreshButton.className = 'btn-neon';
      refreshButton.textContent = copy.paymentRefresh;
      refreshButton.addEventListener('click', () => {
        statusAttempts = 0;
        void refreshStatus();
      });
      // Revalidate the order on the server even when it already has a Checkout
      // session. A link left in an older tab could skip a later booking pause.
      retryCheckoutButton = document.createElement('button');
      retryCheckoutButton.type = 'button';
      retryCheckoutButton.className = 'btn-neon';
      retryCheckoutButton.textContent = copy.paymentResume;
      retryCheckoutButton.style.display = 'none';
      retryCheckoutButton.addEventListener('click', async () => {
        if (statusPending || !validCredentials(resumeCredentials)) return;
        statusPending = true;
        if (!allowBookingStage(await readBookingAvailability(), 'submit', retryCheckoutButton)) {
          statusPending = false;
          return;
        }
        refreshButton.disabled = true;
        retryCheckoutButton.disabled = true;
        statusMessage.textContent = copy.paymentRedirect;
        try {
          await requestCheckout({
            request_id: resumeCredentials.orderId,
            statusToken: resumeCredentials.statusToken,
            resume: true,
          });
        } catch (error) {
          statusMessage.textContent = error.message || copy.paymentStatusError;
        } finally {
          statusPending = false;
          refreshButton.disabled = false;
          retryCheckoutButton.disabled = false;
        }
      });
      actions.append(refreshButton, retryCheckoutButton);
      statusPanel.append(title, statusMessage, actions);
      if (returnMount) returnMount.append(statusPanel);
      else (document.querySelector('.booking-hero') || modal).before(statusPanel);
    };
    const refreshStatus = async () => {
      if (statusPending || !validCredentials(resumeCredentials)) return;
      window.clearTimeout(pollTimer);
      ensureStatusPanel();
      statusPending = true;
      refreshButton.disabled = true;
      statusMessage.textContent = copy.paymentChecking;
      retryCheckoutButton.style.display = 'none';
      try {
        const params = new URLSearchParams({ order: resumeCredentials.orderId, token: resumeCredentials.statusToken });
        const response = await fetch(`/payment-status?${params}`, {
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error('Payment status unavailable');
        statusPanel.dataset.paymentState = result.paymentStatus;
        statusPanel.dataset.bookingState = result.bookingStatus;
        if (result.paymentStatus === 'paid') {
          onPaid?.(resumeCredentials.orderId);
          statusMessage.textContent =
            result.bookingStatus === 'confirmed'
              ? copy.paymentConfirmed
              : result.bookingStatus === 'requires_attention'
                ? copy.paymentAttention
                : copy.paymentSuccess;
        } else if (result.paymentStatus === 'expired' || result.paymentStatus === 'failed') {
          statusMessage.textContent = result.paymentStatus === 'expired' ? copy.paymentExpired : copy.paymentFailed;
        } else if (result.checkoutPaused === true) {
          statusMessage.textContent = copy.paymentPaused;
        } else {
          statusMessage.textContent = cancelledReturn ? copy.paymentCancelled : copy.paymentPending;
          if (safeCheckoutUrl(result.checkoutUrl) || (result.retryable === true && form)) {
            retryCheckoutButton.style.display = '';
          }
          if (!cancelledReturn && ++statusAttempts < 10 && !document.hidden)
            pollTimer = window.setTimeout(() => {
              void refreshStatus();
            }, 3000);
        }
      } catch {
        statusMessage.textContent = copy.paymentStatusError;
      } finally {
        statusPending = false;
        refreshButton.disabled = false;
      }
    };
    const params = new URLSearchParams(window.location.search);
    if (params.has('payment')) {
      const returned = { orderId: params.get('order'), statusToken: params.get('token') };
      cancelledReturn = params.get('payment') === 'cancelled';
      const cleanUrl = new URL(window.location.href);
      ['payment', 'order', 'token', 'session_id'].forEach(name => cleanUrl.searchParams.delete(name));
      window.history.replaceState(window.history.state, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      ensureStatusPanel();
      if (validCredentials(returned)) {
        resumeCredentials = returned;
        saveCredentials(returned);
        void refreshStatus();
      } else statusMessage.textContent = copy.paymentStatusError;
    } else {
      resumeCredentials = readCredentials();
      if (resumeCredentials) void refreshStatus();
    }
    window.addEventListener('pagehide', () => window.clearTimeout(pollTimer));
    if (!form) return;
    form.addEventListener('input', () => {
      attempt = null;
    });
    form.addEventListener('change', event => {
      attempt = null;
      if (event.target.name === 'payment_choice') resetSummaryConfirmation();
    });

    return {
      ready: configuration,
      label: () => depositLabel,
      submit: async (submitBtn, isConfirmed) => {
        await configuration;
        if (!isConfirmed()) return;
        if (!enabled) {
          showValidationMessage(copy.paymentUnavailable, submitBtn);
          return;
        }
        if (form.querySelector('input[name="payment_choice"]:checked')?.value !== 'online') return;
        if (!(await verification.verify()) || !isConfirmed()) return;
        const originalText = submitBtn?.textContent || '';
        if (submitBtn) submitBtn.textContent = copy.paymentRedirect;
        attempt ||= newAttempt();
        saveCredentials(attempt);
        try {
          const data = new FormData(form);
          data.delete('pet_photo');
          const payload = Object.fromEntries(data.entries());
          payload.request_id = attempt.orderId;
          payload.statusToken = attempt.statusToken;
          const turnstile = form.querySelector('.turnstile-widget')?.dataset.turnstileToken;
          if (turnstile) payload['cf-turnstile-response'] = turnstile;
          await requestCheckout(payload);
        } catch (error) {
          verification.reset();
          showValidationMessage(error.message || copy.paymentFailed, submitBtn);
        } finally {
          if (submitBtn) submitBtn.textContent = originalText;
        }
      },
    };
  };

  const openingNoticeCopy = {
    ru: {
      title: 'Салон готовится к открытию',
      description: 'Онлайн-запись пока закрыта. Вы можете посмотреть услуги и цены.',
      paused: 'Онлайн-запись временно приостановлена',
      unsent: 'Заявка не отправлена. Время не забронировано, оплата не списана. Вы можете вернуться к выбранным услугам.',
      unavailable: 'Онлайн-запись временно недоступна',
      retry: 'Пожалуйста, попробуйте позже. Прайс-лист и условия салона доступны.',
      prices: 'Прайс-лист', terms: 'Условия салона', continue: 'Продолжить', social: 'Соцсети', close: 'Закрыть',
    },
    uk: {
      title: 'Салон готується до відкриття',
      description: 'Онлайн-запис поки закрито. Ви можете переглянути послуги та ціни.',
      paused: 'Онлайн-запис тимчасово призупинено',
      unsent: 'Заявку не надіслано. Час не заброньовано, кошти не списано. Ви можете повернутися до вибраних послуг.',
      unavailable: 'Онлайн-запис тимчасово недоступний',
      retry: 'Будь ласка, спробуйте пізніше. Прайс-лист та умови салону доступні.',
      prices: 'Прайс-лист', terms: 'Умови салону', continue: 'Продовжити', social: 'Соцмережі', close: 'Закрити',
    },
    de: {
      title: 'Der Salon bereitet die Eröffnung vor',
      description: 'Die Online-Buchung ist noch geschlossen. Sie können sich über Leistungen und Preise informieren.',
      paused: 'Online-Buchung vorübergehend pausiert',
      unsent: 'Ihre Anfrage wurde nicht gesendet. Kein Termin wurde gebucht und kein Geld abgebucht. Ihre Auswahl bleibt erhalten.',
      unavailable: 'Online-Buchung vorübergehend nicht verfügbar',
      retry: 'Bitte versuchen Sie es später erneut. Die Preisliste und die Salonbedingungen sind verfügbar.',
      prices: 'Preisliste', terms: 'Salonbedingungen', continue: 'Weiter', social: 'Soziale Netzwerke', close: 'Schließen',
    },
    en: {
      title: 'The salon is preparing to open',
      description: 'Online booking is currently closed. You can still browse services and prices.',
      paused: 'Online booking is temporarily paused',
      unsent: 'Your request was not sent. No appointment was reserved and no payment was taken. You can return to your selected services.',
      unavailable: 'Online booking is temporarily unavailable',
      retry: 'Please try again later. You can still view the price list and salon terms.',
      prices: 'Price list', terms: 'Salon terms', continue: 'Continue', social: 'Social media', close: 'Close',
    },
  };
  const bookingEntrySelector =
    '#open-booking-btn,.header-online-btn,.select-service-btn,.online-order-btn,[data-open-booking],' +
    '[data-price-modal-booking],[data-client-registration-booking],[data-booking-draft-resume]';
  const bookingRoute = /^\/(?:de|en|ru|uk)\/onlayn-bronirovanie(?:\.html)?\/?$/;
  const bookingStages = ['entry', 'pet', 'schedule', 'contacts', 'submit', 'open'];
  let bookingAvailabilityRequest;
  let pendingBookingAction;
  let checkedBookingStage;
  let openingNotice;
  let openingNoticeOpener;

  const showBookingOpeningNotice = (opener = document.activeElement, stage = 'entry', target) => {
    const locale = Object.hasOwn(openingNoticeCopy, pageLang) ? pageLang : 'en';
    const copy = openingNoticeCopy[locale];
    if (!openingNotice) {
      openingNotice = document.createElement('dialog');
      openingNotice.className = 'booking-opening-notice opening-portrait';
      const pageModules = document.querySelector('script[src*="/assets/js/page-modules.js"]');
      const versionQuery = pageModules ? new URL(pageModules.src).search : '';
      if (!document.querySelector('link[href*="/opening-material.css"]')) {
        const style = document.createElement('link');
        style.rel = 'stylesheet';
        style.href = `/assets/css/opening-material.css${versionQuery}`;
        document.head.append(style);
      }
      const homeLabels = { ru: 'На главную', uk: 'На головну', en: 'Back to home', de: 'Zur Startseite' };
      openingNotice.setAttribute('aria-labelledby', 'booking-opening-notice-title');
      openingNotice.setAttribute('aria-describedby', 'booking-opening-notice-description');
      openingNotice.innerHTML = `
        <div class="opening-photo-frame"><img class="opening-photo" src="/assets/images/brand/hero-dog.webp" width="960" height="640" alt=""></div>
        <section class="opening-card" data-opening-material data-opening-contour><div class="opening-content">
          <button type="button" class="booking-opening-notice__close" aria-label="${copy.close}">×</button>
          <h2 class="booking-opening-notice__title" id="booking-opening-notice-title" tabindex="-1"></h2>
          <p class="booking-opening-notice__description" id="booking-opening-notice-description"></p>
          <div class="opening-button-contour" data-opening-contour><div class="nav-main"><a data-nav-pill href="/${locale}/">${homeLabels[locale]}</a></div></div>
          <div class="booking-opening-notice__links">
            <div class="booking-opening-notice__actions nav-main">
              <a class="btn-neon" href="/${locale}/prays-list.html">${copy.prices}</a>
              <a class="btn-neon" href="/${locale}/agb.html">${copy.terms}</a>
              <button type="button" class="btn-neon" data-booking-notice-continue>${copy.continue}</button>
            </div>
            <div class="booking-opening-notice__social" role="group" aria-label="${copy.social}"></div>
          </div>
        </div></section>`;
      const social = document.querySelector('footer .footer-socials')?.cloneNode(true);
      const socialSlot = openingNotice.querySelector('.booking-opening-notice__social');
      if (document.documentElement.dataset.disabledSections?.split(/\s+/).includes('social')) {
        socialSlot.remove();
      } else if (social) {
        socialSlot.append(social);
      } else {
        const socialLink = document.createElement('a');
        socialLink.href = `/${locale}/social.html`;
        socialLink.textContent = copy.social;
        socialSlot.append(socialLink);
      }
      openingNotice.querySelectorAll('button').forEach(button => {
        button.addEventListener('click', () => openingNotice.close());
      });
      openingNotice.addEventListener('keydown', event => {
        if (event.key === 'Escape') event.stopPropagation();
      });
      const clearOpeningEffects = () => {
        openingNotice.querySelectorAll('.nav-plasma--active').forEach(effect =>
          window.HundesalonNavPill?.deactivate?.(effect.parentElement));
        openingNotice.querySelectorAll('.nav-plasma').forEach(effect => effect.remove());
      };
      window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
        if (event.matches) clearOpeningEffects();
      });
      openingNotice.addEventListener('close', () => {
        if (openingNotice.open) return;
        clearOpeningEffects();
        document.documentElement.classList.remove('booking-opening-notice-open');
        openingNoticeOpener?.focus({ preventScroll: true });
        openingNoticeOpener = null;
      });
      document.body.append(openingNotice);
      window.HundesalonNavPill?.scan?.(openingNotice);
      // Reuse the launcher's module instance even in unversioned source previews.
      const launcher = document.querySelector('script[src*="/ai-chat.js"]');
      const contourQuery = launcher ? new URL(launcher.src).search : versionQuery;
      void import(`/assets/js/menu-contour.js${contourQuery}`).then(({ initMenuContours }) => initMenuContours()).catch(() => {
        // The notice remains functional if the optional effect is unavailable.
      });
    }

    if (openingNotice.open) return;
    openingNoticeOpener = opener instanceof HTMLElement ? opener : null;
    const title = openingNotice.querySelector('h2');
    const unavailable = stage === 'unavailable' || stage === 'hidden' || stage === 'open';
    const unsent = stage === 'submit' && target === 'submit' && opener?.form?.id === 'booking-form';
    title.textContent = unavailable ? copy.unavailable : stage === 'entry' ? copy.title : copy.paused;
    openingNotice.querySelector('.booking-opening-notice__description').textContent =
      unavailable ? copy.retry : unsent ? copy.unsent : copy.description;
    openingNotice.showModal();
    document.documentElement.classList.add('booking-opening-notice-open');
    title.focus({ preventScroll: true });
  };

  const readBookingAvailability = () => {
    const { bookingStage, disabledSections } = document.documentElement.dataset;
    if (bookingStage === 'hidden' || disabledSections?.split(/\s+/).includes('booking')) return Promise.resolve('hidden');
    bookingAvailabilityRequest ??= fetch('/config/booking-status.json', {
      cache: 'no-store', signal: window.AbortSignal?.timeout?.(5000),
    }).then(async response => {
      if (!response.ok) return 'unavailable';
      const { open, stage = open ? 'open' : 'entry' } = await response.json();
      if (open !== (stage === 'open') || (!bookingStages.includes(stage) && stage !== 'hidden')) return 'unavailable';
      return stage;
    }).catch(() => 'unavailable').finally(() => {
      // Only concurrent checks share a response. Changes in the admin panel apply on the next action.
      bookingAvailabilityRequest = null;
    });
    return bookingAvailabilityRequest;
  };

  const allowBookingStage = (stage, target, opener) => {
    const previewSubmit = target === 'submit' && (document.documentElement.dataset.previewLocalBooking === 'true' ||
      opener?.form?.dataset?.previewWalkthrough === 'true');
    if (!previewSubmit && bookingStages.includes(target) && bookingStages.indexOf(stage) > bookingStages.indexOf(target)) return true;
    showBookingOpeningNotice(opener, stage, target);
    return false;
  };

  const requestBookingAccess = (target, proceed, opener = document.activeElement) => {
    if (openingNotice?.open || pendingBookingAction) return;
    // A replayed click may synchronously enter a more restricted step (e.g. a saved draft).
    if (checkedBookingStage) {
      if (allowBookingStage(checkedBookingStage, target, opener)) proceed();
      return;
    }
    pendingBookingAction = proceed;
    void readBookingAvailability().then(stage => {
      if (pendingBookingAction !== proceed) return;
      pendingBookingAction = null;
      if (!allowBookingStage(stage, target, opener)) return;
      checkedBookingStage = stage;
      try {
        proceed();
      } finally {
        checkedBookingStage = null;
      }
    });
  };

  const guardBookingEntries = () => {
    window.addEventListener('click', event => {
      if (checkedBookingStage) return;
      const control = event.target.closest?.('a[href],button,[data-booking-draft-resume]');
      if (!control) return;
      const isBookingLink = control.matches('a[href]') && bookingRoute.test(control.pathname) &&
        (control.origin === location.origin || control.origin === 'https://hundesalon-nika.com');
      if (!control.matches(bookingEntrySelector) && !isBookingLink) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const target = control.matches('[data-price-modal-booking]') ? 'pet' : 'entry';
      requestBookingAccess(target, () => {
        if (control.isConnected) control.click();
      }, control);
    }, true);
    const url = new URL(location.href);
    if (bookingRoute.test(url.pathname) && !url.searchParams.has('order') && !url.hash) {
      void readBookingAvailability().then(stage => {
        if (stage === 'entry') showBookingOpeningNotice();
      });
    }
  };

  const bindBookingBreedPhoto = (picker, select, catalog) => {
    const data = window.AnimalBreedPhotoData;
    if (!data) return;
    const [sourceLabel, illustration] = {
      ru: ['Источник', 'Иллюстрация'], uk: ['Джерело', 'Ілюстрація'],
      de: ['Quelle', 'Illustration'], en: ['Source', 'Illustration'],
    }[pageLang];
    const frame = document.createElement('figure');
    frame.className = 'booking-selection__photo';
    frame.hidden = true;
    picker.append(frame);
    let activeId;
    select.addEventListener('site-select:preview', ({ detail: id }) => {
      if (id === activeId) return;
      activeId = id;
      const breed = catalog.getBreed(id);
      const category = breed && catalog.getCategory(breed.categoryId);
      // Localised breed lists have different sort orders. Only use stable keys.
      const key = breed && (data.keyByBreedKey?.[category?.source.breedKeys?.[breed.index]]
        || data.keyByMetadataId?.[breed.metadata?.id]);
      const photo = data.entriesByKey?.[key];
      frame.hidden = !photo?.localAsset;
      frame.replaceChildren();
      if (frame.hidden) return;

      const image = new Image();
      image.decoding = 'async';
      image.alt = breed.label;
      image.addEventListener('error', () => {
        if (image.parentNode === frame) frame.hidden = true;
      }, { once: true });
      image.src = photo.localAsset;
      frame.style.setProperty('--breed-image', `url("${photo.localAsset}")`);
      const source = photo.sourceUrl || photo.licenseUrl;
      const credit = document.createElement(/^https:\/\//i.test(source) ? 'a' : 'span');
      const illustrated = photo.sourceType === 'generated' || photo.exactness?.startsWith('illustrative');
      credit.textContent = illustrated ? illustration : [photo.author, photo.license].filter(Boolean).join(' · ');
      credit.dataset.short = illustrated ? illustration : sourceLabel;
      credit.title = `${breed.label} — ${credit.textContent}`;
      if (credit.tagName === 'A') {
        credit.href = source;
        credit.target = '_blank';
        credit.rel = 'noopener noreferrer';
        // This reference lives inside .nav-main but is not a navigation item.
        credit.dataset.nikaTooltip = credit.title;
        credit.setAttribute('aria-label', `${sourceLabel}: ${credit.title}`);
      }
      frame.append(image, credit);
    });
  };

  const initBookingModal = () => {
    const modal = document.getElementById('booking-modal');
    if (!modal) return;
    const isPriceFlow = modal.hasAttribute('data-price-booking-flow');
    const flowCopy = ({
      ru: { steps: ['Услуга', 'Питомец', 'Дата и время', 'Контакты'], back: 'Назад', selection: 'Выбранный уход' },
      uk: { steps: ['Послуга', 'Улюбленець', 'Дата й час', 'Контакти'], back: 'Назад', selection: 'Обраний догляд' },
      de: { steps: ['Leistung', 'Tier', 'Datum und Uhrzeit', 'Kontakt'], back: 'Zurück', selection: 'Ausgewählte Pflege' },
      en: { steps: ['Service', 'Pet', 'Date and time', 'Contact'], back: 'Back', selection: 'Selected care' },
    })[pageLang] || { steps: ['Service', 'Pet', 'Date and time', 'Contact'], back: 'Back', selection: 'Selected care' };
    const createUploadSessionId = () => {
      if (typeof window.crypto?.randomUUID === 'function') return window.crypto.randomUUID();
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    };

    if (modal.closest('.site-scroll-root')) {
      document.body.appendChild(modal);
    }

    let closeControl = modal.querySelector('.modal-close');
    let minimizeControl = null;
    const closeTriggers = modal.querySelectorAll('[data-booking-close]');
    const form = modal.querySelector('#booking-form');
    const bookingDraft = !isPriceFlow && form && !form.hidden && !form.inert ? window.HundesalonBookingDraft : null;
    if (bookingDraft && closeControl) {
      const actions = document.createElement('div');
      actions.className = 'booking-window-actions';
      minimizeControl = document.createElement('button');
      minimizeControl.type = 'button';
      minimizeControl.className = 'booking-window-action';
      minimizeControl.dataset.bookingMinimize = '';
      const arrow = document.createElement('span');
      arrow.className = 'site-icon-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      minimizeControl.append(arrow);

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'modal-close booking-window-action';
      close.textContent = '×';
      actions.append(minimizeControl, close);
      closeControl.replaceWith(actions);
      closeControl = close;
    }
    const serviceList = modal.querySelector('#service-list');
    const calendarContainer = modal.querySelector('#calendar-container');
    const timeSlotsContainer = modal.querySelector('#time-slots-container');
    const selectedServiceField = modal.querySelector('#selected-service');
    const selectedDateField = modal.querySelector('#selected-date');
    const selectedTimeField = modal.querySelector('#selected-time');
    const bookingFileInput = modal.querySelector('input[name="pet_photo"]');
    const bookingFileName = modal.querySelector('[data-booking-file-name]');
    const privacyInput = modal.querySelector('input[name="privacy_consent"]');
    const agbInput = modal.querySelector('input[name="agb_consent"]');
    const getPaymentChoice = () => modal.querySelector('input[name="payment_choice"]:checked')?.value || 'salon_cash';
    const uploadedFileUrlField = modal.querySelector('input[name="uploaded_file_url"]');
    const bookingSummary = modal.querySelector('[data-booking-summary]');
    const bookingFilePreview = modal.querySelector('[data-booking-file-preview]');
    if (isPriceFlow) {
      const indicator = modal.querySelector('.step-indicator');
      if (indicator?.querySelectorAll('.step').length === 3) {
        const selectionStep = document.createElement('div');
        selectionStep.className = 'step';
        indicator.prepend(selectionStep);
      }
    }
    const steps = Array.from(modal.querySelectorAll('.step'));
    const panels = {
      ...(isPriceFlow ? { 0: modal.querySelector('[data-booking-price-selection]') } : {}),
      1: modal.querySelector('#step-1'),
      2: modal.querySelector('#step-2'),
      3: modal.querySelector('#step-3'),
    };
    const breedStepHeading = panels[1]?.querySelector('h3');
    if (breedStepHeading) breedStepHeading.tabIndex = -1;
    const nextStep1 = modal.querySelector('#next-step-1');
    const nextStep2 = modal.querySelector('#next-step-2');
    const prevStep2 = modal.querySelector('#prev-step-2');
    const prevStep3 = modal.querySelector('#prev-step-3');
    const openTriggers = document.querySelectorAll(
      '#open-booking-btn, .select-service-btn, .online-order-btn, [data-price-modal-booking]'
    );

    if (
      !form ||
      !serviceList ||
      !calendarContainer ||
      !timeSlotsContainer ||
      !selectedServiceField ||
      !selectedDateField ||
      !selectedTimeField
    ) {
      return;
    }

    if (bookingCatalog && !isPriceFlow) {
      modal.querySelector('.step-indicator .step')?.replaceChildren(bookingCopy.serviceStep);
      panels[1]?.querySelector('h3')?.replaceChildren(bookingCopy.chooseBreed);
      modal.querySelector('.step-indicator .step:nth-child(2)')?.replaceChildren(bookingCopy.datetimeStep);
      panels[2]?.querySelector('h3')?.replaceChildren(bookingCopy.datetimeTitle);
    }
    if (isPriceFlow) {
      steps.forEach((step, index) => step.replaceChildren(`${index + 1}. ${flowCopy.steps[index] || ''}`));
      panels[1]?.querySelector('h3')?.replaceChildren(flowCopy.steps[1]);
    }
    steps.forEach(step => {
      const parts = /^(\d+\.)\s+(.+)$/.exec(step.textContent.trim());
      if (!parts) return;
      if (!isPriceFlow) {
        step.replaceChildren(parts[2]);
        return;
      }
      const number = document.createElement('span');
      number.className = 'booking-step-number';
      number.textContent = parts[1];
      const label = document.createElement('span');
      label.className = 'booking-step-label';
      label.textContent = parts[2];
      step.replaceChildren(number, ' ', label);
    });

    const step2Panel = panels[2];
    const nativeFieldsGrid = modal.querySelector('[data-booking-native-fields]');
    let datetimeBody = step2Panel?.querySelector('.booking-datetime-body');
    let datetimeStatusEl = step2Panel?.querySelector('[data-booking-datetime-status]');
    let calendarBlockEl = step2Panel?.querySelector('.booking-datetime-block--calendar');
    let timeBlockEl = step2Panel?.querySelector('.booking-datetime-block--time');
    let choiceRowEl = step2Panel?.querySelector('[data-booking-datetime-choice]');
    let monthTitleEl = step2Panel?.querySelector('[data-booking-month-title]');
    let timeHintEl = step2Panel?.querySelector('[data-booking-time-hint]');
    let availabilityStatusEl = step2Panel?.querySelector('[data-booking-availability-status]');
    let choiceDateEl = step2Panel?.querySelector('[data-booking-choice-date]');
    let choiceTimeEl = step2Panel?.querySelector('[data-booking-choice-time]');

    const formatDisplayDate = isoDate => {
      if (!isoDate) {
        return '';
      }

      const [year, month, day] = isoDate.split('-').map(Number);
      return new Intl.DateTimeFormat(bookingLocale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(year, month - 1, day));
    };

    const formatMonthTitle = referenceDate => {
      return new Intl.DateTimeFormat(bookingLocale, {
        month: 'long',
        year: 'numeric',
      }).format(referenceDate);
    };

    const ensureDatetimeBlock = (className, kickerText, metaSelector) => {
      const blockSelector = `.${className.split(' ')[0]}`;
      let blockEl = step2Panel?.querySelector(blockSelector);

      if (!blockEl) {
        blockEl = document.createElement('section');
        blockEl.className = `booking-datetime-block ${className}`;
        blockEl.innerHTML = `
          <div class="booking-datetime-block__head">
            <span class="booking-datetime-block__kicker"></span>
            <span class="booking-datetime-block__meta" ${metaSelector}></span>
          </div>`;
        blockEl.querySelector('.booking-datetime-block__kicker').textContent = kickerText;
      }

      return blockEl;
    };

    const buildDatetimeStepLayout = () => {
      if (!step2Panel) {
        return;
      }

      const step2Buttons = step2Panel.querySelector('.modal-buttons');

      step2Panel.querySelector('[data-booking-datetime-summary]')?.remove();
      step2Panel.querySelectorAll('.booking-datetime-section').forEach(section => {
        if (calendarContainer.parentElement === section) {
          section.removeChild(calendarContainer);
        }

        if (timeSlotsContainer.parentElement === section) {
          section.removeChild(timeSlotsContainer);
        }

        section.remove();
      });
      step2Panel.querySelector('.booking-datetime-panels')?.remove();

      if (!datetimeBody) {
        datetimeBody = document.createElement('div');
        datetimeBody.className = 'booking-datetime-body';
        step2Panel.insertBefore(datetimeBody, step2Buttons);
      }

      if (!datetimeStatusEl) {
        datetimeStatusEl = document.createElement('div');
        datetimeStatusEl.className = 'booking-datetime-status';
        datetimeStatusEl.dataset.bookingDatetimeStatus = '';
        datetimeStatusEl.dataset.state = 'date';
      }

      calendarBlockEl = ensureDatetimeBlock(
        'booking-datetime-block--calendar',
        bookingCopy.labels.date,
        'data-booking-month-title'
      );
      monthTitleEl = calendarBlockEl.querySelector('[data-booking-month-title]');

      timeBlockEl = ensureDatetimeBlock(
        'booking-datetime-block--time is-awaiting-date',
        bookingCopy.labels.time,
        'data-booking-time-hint'
      );
      timeHintEl = timeBlockEl.querySelector('[data-booking-time-hint]');

      if (!availabilityStatusEl) {
        availabilityStatusEl = document.createElement('p');
        availabilityStatusEl.className = 'booking-availability-status';
        availabilityStatusEl.dataset.bookingAvailabilityStatus = '';
        availabilityStatusEl.setAttribute('aria-live', 'polite');
      }

      if (!choiceRowEl) {
        choiceRowEl = document.createElement('div');
        choiceRowEl.className = 'booking-datetime-choice';
        choiceRowEl.dataset.bookingDatetimeChoice = '';
        choiceRowEl.innerHTML = `
          <div class="booking-datetime-choice__item" data-booking-choice-item="date" data-filled="false">
            <span class="booking-datetime-choice__label"></span>
            <span class="booking-datetime-choice__value" data-booking-choice-date>—</span>
          </div>
          <div class="booking-datetime-choice__item" data-booking-choice-item="time" data-filled="false">
            <span class="booking-datetime-choice__label"></span>
            <span class="booking-datetime-choice__value" data-booking-choice-time>—</span>
          </div>`;
        choiceRowEl.querySelector('[data-booking-choice-item="date"] .booking-datetime-choice__label').textContent =
          bookingCopy.labels.date;
        choiceRowEl.querySelector('[data-booking-choice-item="time"] .booking-datetime-choice__label').textContent =
          bookingCopy.labels.time;
      }

      choiceDateEl = choiceRowEl.querySelector('[data-booking-choice-date]');
      choiceTimeEl = choiceRowEl.querySelector('[data-booking-choice-time]');

      calendarBlockEl.appendChild(calendarContainer);
      timeBlockEl.appendChild(timeSlotsContainer);
      timeBlockEl.appendChild(availabilityStatusEl);

      datetimeBody.append(datetimeStatusEl, calendarBlockEl, timeBlockEl, choiceRowEl);

      if (nativeFieldsGrid) {
        nativeFieldsGrid.classList.add('booking-native-grid--hidden');
        if (form && nativeFieldsGrid.parentElement !== form) {
          form.append(nativeFieldsGrid);
        }
      }
    };

    const updateDatetimeStepState = () => {
      const hasDate = Boolean(state.selectedDate);
      const hasTime = Boolean(state.selectedTime);
      const monthReference = hasDate
        ? (() => {
            const [year, month, day] = state.selectedDate.split('-').map(Number);
            return new Date(year, month - 1, day);
          })()
        : new Date();

      timeBlockEl?.classList.toggle('is-awaiting-date', !hasDate);
      timeBlockEl?.classList.toggle('is-ready', hasDate && !hasTime);
      timeBlockEl?.classList.toggle('is-complete', hasTime);

      timeSlotsContainer.classList.toggle('is-awaiting-date', !hasDate);
      timeSlotsContainer.classList.toggle('is-ready', hasDate && !hasTime);
      timeSlotsContainer.classList.toggle('is-complete', hasTime);

      if (datetimeStatusEl) {
        if (!hasDate) {
          datetimeStatusEl.textContent = bookingCopy.datetimePickDate;
          datetimeStatusEl.dataset.state = 'date';
        } else if (!hasTime) {
          datetimeStatusEl.textContent = `${bookingCopy.datetimeDateChosen}: ${formatDisplayDate(state.selectedDate)}`;
          datetimeStatusEl.dataset.state = 'time';
        } else {
          datetimeStatusEl.textContent = `${formatDisplayDate(state.selectedDate)} · ${state.selectedTime}`;
          datetimeStatusEl.dataset.state = 'ready';
        }
      }

      if (timeHintEl) {
        timeHintEl.textContent = hasDate ? bookingCopy.datetimePickTime : bookingCopy.datetimePickDate;
      }

      if (monthTitleEl) {
        monthTitleEl.textContent = formatMonthTitle(monthReference);
      }

      if (choiceDateEl) {
        choiceDateEl.textContent = hasDate ? formatDisplayDate(state.selectedDate) : '—';
        choiceDateEl.closest('[data-booking-choice-item]')?.setAttribute('data-filled', hasDate ? 'true' : 'false');
      }

      if (choiceTimeEl) {
        choiceTimeEl.textContent = hasTime ? state.selectedTime : '—';
        choiceTimeEl.closest('[data-booking-choice-item]')?.setAttribute('data-filled', hasTime ? 'true' : 'false');
      }

      if (selectedTimeField) {
        selectedTimeField.disabled = !hasDate;
        if (!hasDate) {
          selectedTimeField.value = '';
        }
      }

      window.requestAnimationFrame(refreshDatetimeScrollState);
    };

    buildDatetimeStepLayout();

    const bookingScrollbars = {
      services: null,
      calendarDays: null,
      timeSlots: null,
      form: null,
    };

    const bindBookingScrollbar = (scrollTarget, thumbParent = scrollTarget) => {
      const bind = window.HundesalonLiquidScrollbar?.bind;
      if (!bind || !scrollTarget || scrollTarget.dataset.customScrollbarBound === 'true') {
        return null;
      }

      scrollTarget.setAttribute('data-custom-scrollbar-host', '');

      return bind({
        scrollTarget,
        thumbParent,
        thumbClass: 'custom-scrollbar-thumb--panel',
        viewportPadding: 10,
        minHeight: 34,
      });
    };

    const getCalendarDaysScroll = () => calendarContainer?.querySelector('.calendar-days-scroll');

    const ensureBookingScrollbars = () => {
      if (!bookingScrollbars.services) {
        bookingScrollbars.services = bindBookingScrollbar(serviceList, serviceList);
      }

      const calendarDaysScroll = getCalendarDaysScroll();
      if (calendarDaysScroll && calendarDaysScroll.dataset.customScrollbarBound !== 'true') {
        bookingScrollbars.calendarDays = bindBookingScrollbar(
          calendarDaysScroll,
          calendarBlockEl || calendarDaysScroll
        );
      }

      if (timeSlotsContainer && timeSlotsContainer.dataset.customScrollbarBound !== 'true') {
        bookingScrollbars.timeSlots = bindBookingScrollbar(timeSlotsContainer, timeBlockEl || timeSlotsContainer);
      }

      const step3Form = panels[3]?.querySelector('form');
      if (step3Form && !bookingScrollbars.form && step3Form.dataset.customScrollbarBound !== 'true') {
        bookingScrollbars.form = bindBookingScrollbar(step3Form, step3Form);
      }
    };

    const refreshBookingScrollbars = () => {
      Object.values(bookingScrollbars).forEach(handle => {
        handle?.updateThumb?.();
      });
    };

    ensureBookingScrollbars();

    const stepIndicator = modal.querySelector('.step-indicator');
    const modalContent = modal.querySelector('.modal-content');
    if (isPriceFlow && stepIndicator && panels[0]) panels[0].before(stepIndicator);
    const modalButtonRows = modal.querySelectorAll('.modal-buttons');
    const siteScrollRoot = document.querySelector('.site-scroll-root');
    let savedSiteScrollTop = 0;
    let wheelBlockHandler = null;
    let touchBlockHandler = null;
    let siteScrollRestoreHandler = null;
    const BOOKING_STEP_MOTION_MS = 420;
    let stepMotionTimer = null;
    let tiltResetTimer = null;
    const flowScrollPositions = new Map();
    const flowFocusTargets = new Map();
    const resolveBookingFocusTarget = element => {
      if (!(element instanceof HTMLElement) || element.matches(':disabled, [hidden], .hidden')) return null;
      let target = element;
      if (element.matches('select.site-select__native')) {
        element.tabIndex = -1;
        target = element.closest('.site-select')?.querySelector('.site-select__trigger');
      }
      if (!(target instanceof HTMLElement) || target.matches(':disabled, [hidden], .hidden, .site-select__native') ||
          target.closest('[hidden], [inert]') || target.getAttribute('aria-disabled') === 'true') return null;
      const style = window.getComputedStyle(target);
      return target.getClientRects().length && style.display !== 'none' && style.visibility !== 'hidden' &&
        Number.parseFloat(style.opacity) !== 0 ? target : null;
    };
    const getBookingFocusTargets = container => [...new Set(Array.from(container?.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex="0"]'
    ) || []).map(resolveBookingFocusTarget).filter(element => element && element.tabIndex >= 0))];
    const getBookingStepEntryFocus = (panel, savedFocus) => {
      const previousFocus = panel?.contains(savedFocus) ? resolveBookingFocusTarget(savedFocus) : null;
      const target = previousFocus || panel?.querySelector('[data-booking-search]') || getBookingFocusTargets(panel)[0];
      return (target?.matches('[data-booking-search]') ? breedStepHeading : target) || closeControl;
    };
    let flowBackButton = null;
    if (isPriceFlow && modalContent) {
      flowBackButton = document.createElement('button');
      flowBackButton.type = 'button';
      flowBackButton.className = 'btn-neon price-booking-flow__back booking-flow-back';
      flowBackButton.dataset.bookingFlowBack = '';
      flowBackButton.setAttribute('aria-label', flowCopy.back);
      flowBackButton.style.minWidth = '44px';
      flowBackButton.style.minHeight = '44px';
      flowBackButton.hidden = true;
      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.className = 'site-icon-arrow site-icon-arrow-left';
      flowBackButton.appendChild(arrow);
      closeControl?.insertAdjacentElement('beforebegin', flowBackButton);
    }

    const keepBookingModalViewportAtTop = () => {
      modalContent?.scrollTo?.({ top: 0, left: 0, behavior: 'auto' });
      if (siteScrollRoot) {
        siteScrollRoot.scrollTop = savedSiteScrollTop;
      }
    };

    modal.addEventListener('focusin', event => {
      if (event.target.closest('#booking-modal .calendar-day, #booking-modal .time-slot')) {
        window.requestAnimationFrame(keepBookingModalViewportAtTop);
      }
    });

    const ensureBookingGlassLayers = () => {
      if (!modalContent || modalContent.querySelector('.booking-glass-lens')) {
        return;
      }

      const lens = document.createElement('span');
      lens.className = 'booking-glass-lens booking-glass-layer';
      lens.setAttribute('aria-hidden', 'true');

      const caustic = document.createElement('span');
      caustic.className = 'booking-glass-caustic booking-glass-layer';
      caustic.setAttribute('aria-hidden', 'true');

      modalContent.insertBefore(caustic, modalContent.firstChild);
      modalContent.insertBefore(lens, modalContent.firstChild);
    };

    const resetBookingTilt = () => {
      modalContent?.style.setProperty('--booking-light-x', '0px');
      modalContent?.style.setProperty('--booking-light-y', '0px');
      modal.classList.remove('is-tilting');
    };

    const handleBookingPointerMove = event => {
      if (!modal.classList.contains('active') || !modalContent || modal.classList.contains('is-closing')) {
        return;
      }
      const rect = modalContent.getBoundingClientRect();
      if (!rect.width || !rect.height) {
        return;
      }

      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;

      modal.classList.add('is-tilting');
      // Move only the non-interactive glass lighting; form controls must not dodge the pointer.
      modalContent.style.setProperty('--booking-light-x', `${(x * 18).toFixed(2)}px`);
      modalContent.style.setProperty('--booking-light-y', `${(y * 14).toFixed(2)}px`);

      if (tiltResetTimer) {
        window.clearTimeout(tiltResetTimer);
      }

      tiltResetTimer = window.setTimeout(() => {
        resetBookingTilt();
        tiltResetTimer = null;
      }, 900);
    };

    ensureBookingGlassLayers();

    if (window.matchMedia('(pointer: fine)').matches) {
      modal.addEventListener('pointermove', handleBookingPointerMove, { passive: true });
      modal.addEventListener('pointerleave', resetBookingTilt, { passive: true });
    }

    serviceList.classList.add('nav-main');
    timeSlotsContainer.classList.add('nav-main');
    stepIndicator?.classList.add('nav-main');
    modalButtonRows.forEach(row => row.classList.add('nav-main'));

    const sanitizeModalActionButtons = () => {
      modal.querySelectorAll('.modal-buttons .filter-btn').forEach(button => {
        button.classList.remove('online-order-pill', 'booking-modal-cta', 'active');
        button.removeAttribute('aria-current');
        button.setAttribute('aria-selected', 'false');
        button.querySelectorAll('.nav-plasma--active, .nav-plasma').forEach(layer => layer.remove());
        window.HundesalonNavPill?.deactivate?.(button);
        delete button.dataset.navPillBound;
      });
    };

    modal.querySelectorAll('.btn-modal:not(.btn-modal-primary)').forEach(button => {
      button.classList.add('filter-btn');
    });
    modal.querySelectorAll('.btn-modal-primary').forEach(button => {
      button.classList.remove('online-order-pill', 'booking-modal-cta');
      button.classList.add('filter-btn');
    });
    sanitizeModalActionButtons();

    document.querySelectorAll('.select-btn-wrapper').forEach(wrapper => {
      if (wrapper.closest('[data-price-configurator]')) {
        return;
      }

      wrapper.classList.add('nav-main');
      wrapper.querySelector('.select-service-btn')?.classList.add('filter-btn');
    });

    const scanBookingNavPills = (root = modal) => {
      window.HundesalonNavPill?.scan?.(root);
    };

    const clearBookingPillGroup = buttons => {
      buttons.forEach(button => {
        button.classList.remove('active', 'selected');
        button.setAttribute('aria-selected', 'false');
        button.removeAttribute('aria-current');
        window.HundesalonNavPill?.deactivate?.(button);
      });
    };

    const activateBookingPill = button => {
      if (!button) {
        return;
      }

      button.classList.add('active');
      button.classList.remove('selected');
      button.setAttribute('aria-selected', 'true');
      button.setAttribute('aria-current', 'true');
      window.HundesalonNavPill?.activate?.(button);
    };

    const refreshDatetimeScrollState = () => {
      if (!datetimeBody) {
        return;
      }

      datetimeBody.classList.remove('has-overflow', 'can-scroll-more');
    };

    const lockSiteScroll = () => {
      if (wheelBlockHandler) document.removeEventListener('wheel', wheelBlockHandler, { capture: true });
      if (touchBlockHandler) document.removeEventListener('touchmove', touchBlockHandler, { capture: true });

      siteScrollRoot?.classList.add('booking-scroll-locked');
      document.documentElement.classList.add('booking-modal-open');
      document.body.classList.add('booking-modal-open');

      if (siteScrollRestoreHandler && siteScrollRoot) {
        siteScrollRoot.removeEventListener('scroll', siteScrollRestoreHandler);
      }

      siteScrollRestoreHandler = () => {
        if (modal.classList.contains('active') && siteScrollRoot && siteScrollRoot.scrollTop !== savedSiteScrollTop) {
          siteScrollRoot.scrollTop = savedSiteScrollTop;
        }
      };
      siteScrollRoot?.addEventListener('scroll', siteScrollRestoreHandler, { passive: true });

      const resolveBookingWheelScrollTarget = target => {
        const candidates = [
          target.closest('#booking-modal .calendar-days-scroll'),
          target.closest('#booking-modal #time-slots-container'),
          target.closest('#booking-modal .booking-datetime-body'),
          target.closest('#booking-modal .service-list'),
          target.closest('#booking-modal .booking-step.active'),
          target.closest('#booking-modal #booking-form'),
        ].filter(Boolean);

        return candidates.find(element => element.scrollHeight > element.clientHeight + 2) || null;
      };

      wheelBlockHandler = event => {
        // Custom selects handle their own wheel events without scrolling the booking panel.
        if (!modal.classList.contains('active') || (
          event.target instanceof Element && event.target.closest('#booking-modal .site-select__menu')
        )) {
          return;
        }

        const scrollable = resolveBookingWheelScrollTarget(event.target);
        if (!scrollable) {
          event.preventDefault();
          return;
        }

        const maxScroll = scrollable.scrollHeight - scrollable.clientHeight;
        if (maxScroll <= 0) {
          event.preventDefault();
          return;
        }

        const nextScrollTop = Math.max(0, Math.min(maxScroll, scrollable.scrollTop + event.deltaY));
        scrollable.scrollTop = nextScrollTop;
        event.preventDefault();
      };

      touchBlockHandler = event => {
        // Keep native touch panning inside the select's overscroll-contained list.
        if (!modal.classList.contains('active') || (
          event.target instanceof Element && event.target.closest('#booking-modal .site-select__menu')
        )) {
          return;
        }

        if (
          event.target.closest(
            '.calendar-days-scroll, #time-slots-container, .service-list, #booking-form, .modal-content'
          )
        ) {
          return;
        }

        event.preventDefault();
      };

      document.addEventListener('wheel', wheelBlockHandler, { passive: false, capture: true });
      document.addEventListener('touchmove', touchBlockHandler, { passive: false, capture: true });
    };

    const unlockSiteScroll = () => {
      if (siteScrollRestoreHandler && siteScrollRoot) {
        siteScrollRoot.removeEventListener('scroll', siteScrollRestoreHandler);
        siteScrollRestoreHandler = null;
      }

      siteScrollRoot?.classList.remove('booking-scroll-locked');
      if (siteScrollRoot) {
        siteScrollRoot.scrollTop = savedSiteScrollTop;
      }
      document.documentElement.classList.remove('booking-modal-open');
      document.body.classList.remove('booking-modal-open');

      if (wheelBlockHandler) {
        document.removeEventListener('wheel', wheelBlockHandler, { capture: true });
        wheelBlockHandler = null;
      }

      if (touchBlockHandler) {
        document.removeEventListener('touchmove', touchBlockHandler, { capture: true });
        touchBlockHandler = null;
      }
    };

    const updateStepTabs = () => {
      steps.forEach((item, index) => {
        const stepNumber = index + (isPriceFlow ? 0 : 1);
        const isActive = stepNumber === state.step;
        const isComplete = stepNumber < state.step;

        item.classList.toggle('is-complete', isComplete);
        item.setAttribute('aria-selected', isActive ? 'true' : 'false');
        item.setAttribute('tabindex', isActive ? '0' : '-1');
        if (isPriceFlow && stepNumber === 0) item.hidden = !state.priceSelectionActive && state.step !== 0;

        if (isActive) {
          activateBookingPill(item);
        } else {
          item.classList.remove('active');
          item.removeAttribute('aria-current');
          window.HundesalonNavPill?.deactivate?.(item);
        }
      });
    };

    const navigateToStep = targetStep => {
      if (targetStep === state.step || bookingSubmissionPending) return;
      if (targetStep === 0) {
        setStep(0);
        return;
      }
      if (isPriceFlow && state.step === 0) {
        modal.querySelector('[data-price-modal-booking]')?.click();
        return;
      }
      requestBookingAccess(bookingStages[targetStep], () => enterBookingStep(targetStep));
    };

    const enterBookingStep = targetStep => {
      if (targetStep < state.step) {
        setStep(targetStep);
        return;
      }
      if (isPriceFlow && state.step === 1 && targetStep > 1) {
        moveToDateStep();
        if (state.step === 2 && targetStep === 3) moveToContactStep();
        return;
      }

      if (targetStep === 2) {
        moveToDateStep();
        return;
      }

      if (targetStep === 3) {
        if (!state.selectedService) {
          setStep(1);
          showValidationMessage(
            bookingCopy.chooseService,
            serviceList.querySelector('[data-booking-service], .service-option')
          );
          return;
        }

        moveToContactStep();
      }
    };

    if (stepIndicator) {
      stepIndicator.setAttribute('role', 'tablist');
    }

    steps.forEach((stepEl, index) => {
      const stepNumber = index + (isPriceFlow ? 0 : 1);
      stepEl.classList.add('filter-btn');
      stepEl.setAttribute('role', 'tab');
      stepEl.dataset.bookingStep = String(stepNumber);

      if (stepEl.tagName !== 'BUTTON') {
        stepEl.setAttribute('tabindex', stepNumber === 1 ? '0' : '-1');
      }

      stepEl.addEventListener('click', () => navigateToStep(stepNumber));
      stepEl.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          navigateToStep(stepNumber);
        }
      });
    });

    timeSlotsContainer?.addEventListener('scroll', refreshDatetimeScrollState, { passive: true });
    window.addEventListener('resize', refreshDatetimeScrollState, { passive: true });

    // Add missing accessibility hooks without having to duplicate markup across all pages.
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-hidden', 'true');

    if (minimizeControl) {
      const actionsCopy = {
        ru: ['Свернуть запись', 'Закрыть без сохранения'],
        uk: ['Згорнути запис', 'Закрити без збереження'],
        de: ['Terminanfrage minimieren', 'Ohne Speichern schließen'],
        en: ['Minimize booking', 'Close without saving'],
      };
      const [minimizeLabel, closeLabel] = actionsCopy[pageLang] || actionsCopy.en;
      minimizeControl.setAttribute('aria-label', minimizeLabel);
      minimizeControl.title = minimizeLabel;
      closeControl.title = closeLabel;
    }

    if (closeControl) {
      closeControl.setAttribute('aria-label', minimizeControl ? closeControl.title : bookingCopy.closeModal);

      if (closeControl.tagName !== 'BUTTON') {
        closeControl.setAttribute('role', 'button');
        closeControl.setAttribute('tabindex', '0');
      }
    }

    const validationMessage = document.createElement('p');
    validationMessage.className = 'booking-validation-message';
    validationMessage.hidden = true;
    validationMessage.setAttribute('aria-live', 'assertive');
    validationMessage.setAttribute('aria-hidden', 'true');
    validationMessage.setAttribute('tabindex', '-1');
    form.prepend(validationMessage);

    const state = {
      step: 1,
      selectedService: selectedServiceField.value || '',
      selectedCategoryId: '',
      selectedBreedId: '',
      selectedServiceId: '',
      selectedExtras: [],
      selectedPrice: '',
      selectedServiceLabel: '',
      selectedPriceOverride: '',
      selectedServiceIds: [],
      priceSelectionSignature: '',
      priceSelectionActive: false,
      selectedPetSpecies: '',
      selectedPetBreedLabel: '',
      promotionKey: '',
      promotionLabel: '',
      promotionPrice: '',
      selectedDate: selectedDateField.value || '',
      selectedTime: selectedTimeField.value || '',
      clientType: '',
      coatCondition: '',
      behavior: '',
      busyIntervals: [],
      availabilityConfigured: false,
      availabilityRequestId: 0,
      summaryConfirmed: false,
      uploadedFileUrl: uploadedFileUrlField?.value || '',
      uploadedFileId: '',
      uploadedFileProof: '',
      uploadSessionId: createUploadSessionId(),
    };
    let lastFocusedElement = null;
    let draftActive = false;
    let minimized = false;
    let minimizedScrollTop = 0;
    let draftFieldFocus = null;
    let draftPhotoKey = '';
    let draftCheckoutId = '';
    let draftPaymentChoice = '';
    let draftAvailability = null;
    let draftPhotoRestorePending = false;
    let draftPhotoWrite = null;
    let lastSavedDraft = '';
    const formatDuration = minutes => {
      const safeMinutes = Math.max(0, Number(minutes) || 0);
      const hours = Math.floor(safeMinutes / 60);
      const remainder = safeMinutes % 60;
      if (pageLang === 'ru') return hours ? `${hours} ч${remainder ? ` ${remainder} мин` : ''}` : `${remainder} мин`;
      if (pageLang === 'uk') return hours ? `${hours} год${remainder ? ` ${remainder} хв` : ''}` : `${remainder} хв`;
      if (pageLang === 'de')
        return hours ? `${hours} Std.${remainder ? ` ${remainder} Min.` : ''}` : `${remainder} Min.`;
      return hours ? `${hours}h${remainder ? ` ${remainder} min` : ''}` : `${remainder} min`;
    };

    const getSelectedTiming = () => {
      if (bookingCatalog?.getTiming) {
        const timingService = state.priceSelectionActive
          ? bookingCatalog.categories.flatMap(category => category.services).find(service => service.id === state.selectedServiceId)
          : null;
        const timing = bookingCatalog.getTiming({
          categoryId: timingService?.categoryId || state.selectedCategoryId,
          breedId: state.selectedBreedId,
          serviceId: state.selectedServiceId,
          clientType: state.clientType || 'new',
          coatCondition: state.coatCondition || 'good',
          behavior: state.behavior || 'calm',
        });
        const extraMinutes = state.selectedExtras.reduce((sum, item) => sum + (item.standardDurationMinutes || 0), 0);
        return { ...timing, standardMinutes: timing.standardMinutes + extraMinutes,
          estimatedMinutes: timing.estimatedMinutes + extraMinutes, safeBlockMinutes: timing.safeBlockMinutes + extraMinutes };
      }

      const standardMinutes = 120;
      const firstVisitExtraMinutes = state.clientType === 'returning' ? 0 : 60;
      const safeBlockMinutes = standardMinutes + firstVisitExtraMinutes + 30;
      return {
        standardMinutes,
        estimatedMinutes: standardMinutes + firstVisitExtraMinutes,
        bufferMinutes: 30,
        safeBlockMinutes,
        firstVisitExtraMinutes,
        coatExtraMinutes: 0,
        behaviourExtraMinutes: 0,
        sizeExtraMinutes: 0,
        slotStepMinutes: 30,
      };
    };

    const formatLocalDate = date => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const resolveBookingPetProfile = () => {
      const selectedBreed = bookingCatalog?.getBreed(state.selectedBreedId);
      const selectedCategory = bookingCatalog?.getCategory?.(state.selectedCategoryId);
      const source = [selectedCategory?.id, selectedCategory?.title, selectedBreed?.label]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase(bookingLocale);
      let key = 'dog';

      if (/guinea|морск|морські|meerschwein/u.test(source)) {
        key = 'guinea_pig';
      } else if (/rabbit|крол|kaninchen/u.test(source)) {
        key = 'rabbit';
      } else if (/small[-\s]?animals?|мелк|дрібн|kleintier|kleine tiere/u.test(source)) {
        key = 'small_animal';
      } else if (/\bcats?\b|кошк|кот|кіт|кішк|katze[n]?/u.test(source)) {
        key = 'cat';
      } else if (/important|важн|важл|wichtig/u.test(source)) {
        key = 'other';
      }

      const labels = {
        dog: bookingCopy.petRegistration.dog,
        cat: bookingCopy.petRegistration.cat,
        small_animal: bookingCopy.petRegistration.smallAnimal,
        rabbit: bookingCopy.petRegistration.rabbit,
        guinea_pig: bookingCopy.petRegistration.guineaPig,
        other: bookingCopy.petRegistration.other,
      };
      if (state.priceSelectionActive && Object.hasOwn(labels, state.selectedPetSpecies)) {
        key = state.selectedPetSpecies;
      }

      return {
        key,
        label: labels[key] || labels.other,
        breedLabel: selectedBreed?.label || (state.priceSelectionActive ? state.selectedPetBreedLabel : '') || '',
      };
    };

    const syncBookingPetProfile = () => {
      if (!bookingCatalog) return;

      const speciesField = form.querySelector('[data-booking-pet-species]');
      const breedField = form.querySelector('[data-booking-pet-breed]');
      if (!speciesField && !breedField) return;

      const profile = resolveBookingPetProfile();
      if (speciesField) speciesField.value = profile.key;
      if (breedField) {
        breedField.value = profile.breedLabel;
        if (profile.breedLabel) {
          breedField.readOnly = true;
          breedField.setAttribute('aria-readonly', 'true');
        } else {
          breedField.readOnly = false;
          breedField.removeAttribute('aria-readonly');
        }
      }
    };

    const syncHiddenFields = () => {
      syncBookingPetProfile();
      selectedServiceField.value = state.selectedService;
      selectedDateField.value = state.selectedDate;
      selectedTimeField.value = state.selectedTime;
      injectHiddenValue(form, 'breed', state.selectedBreedId);
      injectHiddenValue(form, 'service_category', state.selectedCategoryId);
      injectHiddenValue(form, 'service_price', state.selectedPrice);
      if (isPriceFlow) {
        injectHiddenValue(form, 'service_ids', state.priceSelectionActive ? state.selectedServiceIds.join(',') : '');
        injectHiddenValue(form, 'promotion_key', state.priceSelectionActive ? state.promotionKey : '');
        injectHiddenValue(form, 'promotion_label', state.priceSelectionActive ? state.promotionLabel : '');
        injectHiddenValue(form, 'promotion_price', state.priceSelectionActive ? state.promotionPrice : '');
      }
      const timing = getSelectedTiming();
      injectHiddenValue(form, 'booking_client_type', state.clientType);
      injectHiddenValue(form, 'coat_condition', state.coatCondition);
      injectHiddenValue(form, 'behavior', state.behavior);
      injectHiddenValue(form, 'service_duration_minutes', timing.estimatedMinutes);
      injectHiddenValue(form, 'booking_buffer_minutes', timing.bufferMinutes);
      injectHiddenValue(form, 'booking_safe_block_minutes', timing.safeBlockMinutes);
      injectHiddenValue(form, 'booking_confirmation_status', 'requested');
      if (uploadedFileUrlField) {
        uploadedFileUrlField.value = state.uploadedFileUrl;
      }
      injectHiddenValue(form, 'uploaded_file_id', state.uploadedFileId);
      injectHiddenValue(form, 'uploaded_file_proof', state.uploadedFileProof);
      injectHiddenValue(form, 'upload_session_id', state.uploadSessionId);
    };

    const resetSummaryConfirmation = () => {
      state.summaryConfirmed = false;
      bookingSummary?.setAttribute('hidden', 'hidden');
      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn && submitBtn.dataset.originalText) {
        submitBtn.textContent = submitBtn.dataset.originalText;
      }
    };

    const clearValidationMessage = () => {
      validationMessage.textContent = '';
      validationMessage.hidden = true;
      validationMessage.classList.remove('is-visible');
      validationMessage.setAttribute('aria-hidden', 'true');
    };

    const showValidationMessage = (message, focusTarget) => {
      validationMessage.textContent = message;
      validationMessage.hidden = false;
      validationMessage.classList.add('is-visible');
      validationMessage.setAttribute('aria-hidden', 'false');

      window.requestAnimationFrame(() => {
        (isPriceFlow ? resolveBookingFocusTarget(focusTarget) || validationMessage : focusTarget || validationMessage)?.focus?.({ preventScroll: true });
      });
    };

    const isFutureDate = value => {
      if (!value) {
        return false;
      }
      const selected = new Date(`${value}T00:00:00`);
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      return selected >= today;
    };

    const normalizeUploadedFileUrl = rawUrl => {
      try {
        const parsed = new URL(String(rawUrl || ''), window.location.origin);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          return '';
        }
        // Only a Microsoft OneDrive web link returned by /upload is accepted.
        const host = parsed.hostname.replace(/^www\./, '');
        if (
          host === '1drv.ms' ||
          host === 'onedrive.live.com' ||
          host.endsWith('.sharepoint.com') ||
          host.endsWith('.microsoftpersonalcontent.com')
        ) {
          return parsed.toString();
        }
        return '';
      } catch {
        return '';
      }
    };

    const validateBookingFile = () => {
      const file = bookingFileInput?.files?.[0];
      if (!file) {
        return true;
      }

      if (!PET_PHOTO_ALLOWED_TYPES.includes(file.type)) {
        showValidationMessage(bookingCopy.fileType, bookingFileInput);
        return false;
      }

      if (file.size > PET_PHOTO_MAX_BYTES) {
        showValidationMessage(bookingCopy.fileSize, bookingFileInput);
        return false;
      }

      return true;
    };

    const updateBookingFileName = () => {
      if (!bookingFileName) {
        return;
      }

      const file = bookingFileInput?.files?.[0];
      bookingFileName.textContent = file ? file.name : bookingCopy.noFileChosen;
    };

    const renderFilePreview = () => {
      if (!bookingFilePreview || !bookingFileInput) {
        return;
      }

      const file = bookingFileInput.files?.[0];
      if (!file) {
        bookingFilePreview.hidden = true;
        bookingFilePreview.replaceChildren();
        updateBookingFileName();
        return;
      }

      bookingFilePreview.hidden = false;
      bookingFilePreview.replaceChildren();
      const fileLabel = document.createElement('span');
      fileLabel.textContent = `${bookingCopy.labels.file}: ${file.name}`;
      bookingFilePreview.append(fileLabel);
      updateBookingFileName();
    };

    const uploadPetPhotoFile = async file => {
      const metadata = {
        lang: pageLang,
        service: state.selectedService,
        date: state.selectedDate,
        time: state.selectedTime,
      };

      const uploadData = new FormData();
      uploadData.append('file', file);
      uploadData.append('lang', metadata.lang);
      uploadData.append('service', metadata.service);
      uploadData.append('date', metadata.date);
      uploadData.append('time', metadata.time);
      uploadData.append('upload_session_id', state.uploadSessionId);

      const response = await fetch('/upload', {
        method: 'POST',
        body: uploadData,
        headers: { Accept: 'application/json' },
      });
      return response.json().catch(() => ({}));
    };

    const ensureBookingFileUploaded = async () => {
      const file = bookingFileInput?.files?.[0];
      if (!file || state.uploadedFileUrl) {
        return true;
      }

      try {
        const session = state.uploadSessionId;
        const result = await uploadPetPhotoFile(file);
        if (state.uploadSessionId !== session || bookingFileInput.files?.[0] !== file) return false;
        const safeFileUrl = normalizeUploadedFileUrl(result.fileUrl);
        const safeFileId = String(result.fileId || '').slice(0, 220);
        const safeFileProof = String(result.fileProof || '').slice(0, 128);
        if (result.success && safeFileUrl && safeFileId && safeFileProof) {
          state.uploadedFileUrl = safeFileUrl;
          state.uploadedFileId = safeFileId;
          state.uploadedFileProof = safeFileProof;
          syncHiddenFields();
          if (bookingFilePreview) {
            bookingFilePreview.hidden = false;
            const fileUrlText = document.createElement('span');
            fileUrlText.textContent = safeFileUrl;
            bookingFilePreview.appendChild(fileUrlText);
          }
          return true;
        }
        return false;
      } catch {
        return false;
      }
    };

    const renderBookingSummary = ({ nameValue, emailValue, phoneValue }) => {
      if (!bookingSummary) {
        return;
      }

      const labels = bookingCopy.labels;
      const file = bookingFileInput?.files?.[0];
      const choice = getPaymentChoice();
      const paymentLabel =
        choice === 'online' ? [labels.payOnline, bookingPayments?.label()].filter(Boolean).join(' · ') : choice === 'salon_card' ? labels.paySalonCard : labels.paySalonCash;
      const petSpeciesField = form.querySelector('[name="pet_species"]');
      const petSpeciesValue = petSpeciesField?.type === 'hidden'
        ? resolveBookingPetProfile().label
        : petSpeciesField?.selectedOptions?.[0]?.textContent?.trim() || '';
      const petRows = [
        [labels.petName, form.querySelector('[name="pet_name"]')?.value?.trim()],
        [labels.petSpecies, petSpeciesValue],
        [labels.petBreed, form.querySelector('[name="pet_breed"]')?.value?.trim()],
        [labels.petAge, form.querySelector('[name="pet_age"]')?.value?.trim()],
        [labels.petSex, form.querySelector('[name="pet_sex"]')?.selectedOptions?.[0]?.textContent?.trim()],
        [labels.petTag, form.querySelector('[name="pet_tag_number"]')?.value?.trim()],
      ].filter(([, value]) => value);
      const selectedOptionText = selector =>
        serviceList.querySelector(`${selector} option:checked`)?.textContent?.trim() || '';
      const rows = [
        [labels.service, state.selectedService],
        ...(state.selectedBreedId && bookingCatalog
          ? [[labels.breed, bookingCatalog.getBreed(state.selectedBreedId)?.label || '—']]
          : []),
        ...(state.selectedPrice ? [[labels.servicePrice, state.selectedPrice]] : []),
        ...(bookingCatalog
          ? [
              [bookingRiskCopy.labels.clientType, selectedOptionText('[data-booking-client-type]')],
              [bookingRiskCopy.labels.coatCondition, selectedOptionText('[data-booking-coat-condition]')],
              [bookingRiskCopy.labels.behaviour, selectedOptionText('[data-booking-behavior]')],
              [bookingRiskCopy.labels.duration, formatDuration(getSelectedTiming().estimatedMinutes)],
              [bookingRiskCopy.labels.bookingMode, bookingRiskCopy.requested],
            ]
          : []),
        [labels.date, state.selectedDate],
        [labels.time, state.selectedTime],
        [labels.name, nameValue],
        [labels.email, emailValue],
        [labels.phone, phoneValue],
        ...petRows,
        [labels.payment, paymentLabel],
        [labels.file, state.uploadedFileUrl || file?.name || labels.noFile],
      ];

      bookingSummary.replaceChildren();
      const heading = document.createElement('h4');
      heading.textContent = bookingCopy.summaryTitle;
      const list = document.createElement('dl');
      for (const [label, value] of rows) {
        const term = document.createElement('dt');
        term.textContent = label;
        const definition = document.createElement('dd');
        setCurrencyText(definition, value || '—');
        list.append(term, definition);
      }
      bookingSummary.append(heading, list);
      bookingSummary.hidden = false;
    };

    const updateModalLayout = step => {
      modal.classList.remove('is-booking-step-0-active', 'is-booking-step-1-active', 'is-booking-step-2-active', 'is-booking-step-3-active');
      modal.classList.add(`is-booking-step-${step}-active`);

      if (!modalContent) {
        return;
      }

      modalContent.classList.remove('is-booking-step-0', 'is-booking-step-1', 'is-booking-step-2', 'is-booking-step-3');
      modalContent.classList.add(`is-booking-step-${step}`);
      stepIndicator?.style.setProperty('--booking-progress', String(step));
    };

    const resetStepScroll = step => {
      modalContent?.scrollTo?.({ top: 0, behavior: 'auto' });

      const activePanel = panels[step];
      activePanel?.scrollTo?.({ top: 0, behavior: 'auto' });
      activePanel?.querySelector('.calendar-days-scroll')?.scrollTo?.({ top: 0, behavior: 'auto' });
      activePanel?.querySelector('#time-slots-container')?.scrollTo?.({ top: 0, behavior: 'auto' });
      activePanel?.querySelector('.service-list, form')?.scrollTo?.({
        top: 0,
        behavior: 'auto',
      });
    };

    const setStep = (step, { checkAvailability = true } = {}) => {
      pendingBookingAction = null;
      const prevStep = state.step;
      const previousPanel = panels[prevStep];
      if (isPriceFlow && previousPanel) {
        flowScrollPositions.set(prevStep, modalContent?.scrollTop || 0);
        if (previousPanel.contains(document.activeElement)) flowFocusTargets.set(prevStep, document.activeElement);
        if (prevStep !== step && previousPanel.contains(document.activeElement)) document.activeElement.blur?.();
      }
      state.step = step;
      clearValidationMessage();

      if (stepMotionTimer) {
        window.clearTimeout(stepMotionTimer);
        stepMotionTimer = null;
      }

      modal.classList.remove('is-step-forward', 'is-step-back', 'is-transitioning');
      const hasMotion = step !== prevStep && (!isPriceFlow || modal.classList.contains('active'));
      if (hasMotion) {
        modal.classList.add(step > prevStep ? 'is-step-forward' : 'is-step-back');
        stepMotionTimer = window.setTimeout(() => {
          modal.classList.remove('is-step-forward', 'is-step-back', 'is-transitioning');
          if (isPriceFlow) {
            Object.entries(panels).forEach(([key, panel]) => {
              if (!panel) return;
              panel.classList.remove('is-entering', 'is-leaving');
              panel.hidden = Number(key) !== state.step;
            });
            delete modal.dataset.bookingDirection;
          }
          stepMotionTimer = null;
        }, BOOKING_STEP_MOTION_MS);
      }

      Object.entries(panels).forEach(([key, panel]) => {
        if (!panel) return;
        const isActive = Number(key) === step;
        panel.classList.toggle('active', isActive);
        if (isPriceFlow) {
          panel.classList.remove('is-entering', 'is-leaving');
          panel.hidden = !isActive;
          panel.inert = !isActive;
          panel.setAttribute('aria-hidden', String(!isActive));
        }
      });
      if (isPriceFlow) {
        modal.dataset.bookingStep = String(step);
        if (flowBackButton) flowBackButton.hidden = step === 0 || (step === 1 && !state.priceSelectionActive);
        if (hasMotion && previousPanel) {
          modal.dataset.bookingDirection = step > prevStep ? 'forward' : 'back';
          modal.classList.add('is-transitioning');
          previousPanel.hidden = false;
          previousPanel.classList.add('is-leaving');
          panels[step]?.classList.add('is-entering');
        } else {
          delete modal.dataset.bookingDirection;
        }
      }

      steps.forEach((item, index) => {
        item.classList.toggle('active', index + (isPriceFlow ? 0 : 1) === step);
      });

      updateStepTabs();
      updateModalLayout(step);

      if (step === 3) {
        syncBookingPetProfile();
      }

      if (step === 2) {
        renderCalendar();
        renderTimeSlots();
        updateDatetimeStepState();
        if (state.selectedDate && checkAvailability && draftAvailability?.date !== state.selectedDate) {
          loadDateAvailability(state.selectedDate);
        }
      }

      window.requestAnimationFrame(() => {
        if (isPriceFlow) {
          if (state.step !== step || modal.inert) return;
          const currentFocus = resolveBookingFocusTarget(document.activeElement);
          if (currentFocus !== document.activeElement || !panels[step]?.contains(currentFocus)) {
            if (modalContent) modalContent.scrollTop = flowScrollPositions.get(step) || 0;
            getBookingStepEntryFocus(panels[step], flowFocusTargets.get(step))?.focus({ preventScroll: true });
          }
        } else {
          resetStepScroll(step);
          keepBookingModalViewportAtTop();
          if (step === 1 && prevStep !== step && state.step === step && modal.classList.contains('active') && !modal.inert) {
            breedStepHeading?.focus({ preventScroll: true });
          }
        }
        refreshDatetimeScrollState();
        ensureBookingScrollbars();
        refreshBookingScrollbars();
        sanitizeModalActionButtons();
        scanBookingNavPills(modal);
      });
    };
    flowBackButton?.addEventListener('click', () => {
      if (state.step > 0) navigateToStep(state.step - 1);
    });

    const renderServiceList = (restoredCoat = '') => {
      serviceList.innerHTML = '';

      if (!bookingCatalog) {
        const services =
          bookingCopy.services.includes(state.selectedService) || !state.selectedService
            ? bookingCopy.services
            : [state.selectedService, ...bookingCopy.services];
        const serviceButtons = [];

        services.forEach((serviceName, index) => {
          const button = document.createElement('button');
          const isActive = state.selectedService === serviceName;
          button.type = 'button';
          button.className = 'filter-btn service-option';
          button.textContent = serviceName;
          button.style.setProperty('--service-i', String(index));
          button.setAttribute('role', 'tab');
          button.setAttribute('aria-selected', isActive ? 'true' : 'false');
          if (isActive) {
            button.classList.add('active');
            button.setAttribute('aria-current', 'true');
          }
          button.addEventListener('click', () => {
            if (button.classList.contains('active')) return;
            clearBookingPillGroup(serviceButtons);
            activateBookingPill(button);
            state.selectedService = serviceName;
            state.selectedPrice = '';
            syncHiddenFields();
            resetSummaryConfirmation();
            clearValidationMessage();
          });
          serviceButtons.push(button);
          serviceList.appendChild(button);
        });
        scanBookingNavPills(serviceList);
        serviceButtons.filter(button => button.classList.contains('active')).forEach(activateBookingPill);
        return;
      }

      const selection = document.createElement('div');
      selection.className = 'booking-selection';
      const filterCopy = ({
        ru: { search: 'Поиск породы', browse: 'Список пород и категорий', coat: 'Тип шерсти', all: 'Все типы шерсти', empty: 'Породы не найдены' },
        uk: { search: 'Пошук породи', browse: 'Список порід і категорій', coat: 'Тип шерсті', all: 'Усі типи шерсті', empty: 'Породи не знайдено' },
        de: { search: 'Rasse suchen', browse: 'Liste der Rassen und Kategorien', coat: 'Felltyp', all: 'Alle Felltypen', empty: 'Keine Rassen gefunden' },
        en: { search: 'Search breeds', browse: 'List of breeds and categories', coat: 'Coat type', all: 'All coat types', empty: 'No breeds found' },
      })[pageLang];
      selection.innerHTML = `
        <div class="booking-selection__breed" data-booking-breed-picker>
          <div class="booking-selection__field">
            <label for="booking-breed-search">${filterCopy.search}</label>
            <div class="booking-selection__breed-row">
              <input id="booking-breed-search" type="text" inputmode="search" data-booking-search autocomplete="off" />
              <span class="booking-selection__breed-rim" aria-hidden="true"></span>
            </div>
          </div>
          <label class="booking-selection__field">
            <span>${bookingCopy.breedLabel}</span>
            <select data-booking-breed data-site-select-trigger-label="${filterCopy.browse}" data-site-select-search-empty="${filterCopy.empty}" required></select>
          </label>
        </div>
        <label class="booking-selection__field"><span>${filterCopy.coat}</span><select data-booking-coat-filter><option value="">${filterCopy.all}</option></select></label>
        <fieldset class="booking-selection__services"><legend>${bookingCopy.serviceLabel}</legend>
          <select data-booking-service hidden disabled aria-label="${bookingCopy.serviceLabel}"></select>
          <div data-booking-service-buttons></div>
        </fieldset>
        <div class="booking-selection__price" data-booking-price aria-live="polite">
          ${bookingCopy.chooseBreedFirst}
        </div>
        <fieldset class="booking-selection__extras" data-booking-extras></fieldset>
        <p class="booking-selection__intro" data-booking-inclusions></p>
        <fieldset class="booking-selection__risk" data-booking-risk>
          <legend>${bookingRiskCopy.clientTypeLabel}</legend>
          <label class="booking-selection__field">
            <span>${bookingRiskCopy.clientTypeLabel}</span>
            <select data-booking-client-type required>
              <option value="">${bookingRiskCopy.clientTypePlaceholder}</option>
              <option value="new">${bookingRiskCopy.clientTypeNew}</option>
              <option value="returning">${bookingRiskCopy.clientTypeReturning}</option>
            </select>
          </label>
          <label class="booking-selection__field">
            <span>${bookingRiskCopy.coatLabel}</span>
            <select data-booking-coat-condition required>
              <option value="">${bookingRiskCopy.coatPlaceholder}</option>
              <option value="good">${bookingRiskCopy.coatGood}</option>
              <option value="slight_mats">${bookingRiskCopy.coatSlightMats}</option>
              <option value="many_mats">${bookingRiskCopy.coatManyMats}</option>
              <option value="severe_matting">${bookingRiskCopy.coatSevereMatting}</option>
            </select>
          </label>
          <label class="booking-selection__field">
            <span>${bookingRiskCopy.behaviourLabel}</span>
            <select data-booking-behavior required>
              <option value="">${bookingRiskCopy.behaviourPlaceholder}</option>
              <option value="calm">${bookingRiskCopy.behaviourCalm}</option>
              <option value="restless">${bookingRiskCopy.behaviourRestless}</option>
              <option value="very_restless">${bookingRiskCopy.behaviourVeryRestless}</option>
              <option value="aggressive">${bookingRiskCopy.behaviourAggressive}</option>
            </select>
          </label>
          <p class="booking-selection__risk-hint">${bookingRiskCopy.riskHint}</p>
        </fieldset>
        <div class="booking-selection__timing" data-booking-timing aria-live="polite"></div>
      `;

      const breedSelect = selection.querySelector('[data-booking-breed]');
      const serviceSelect = selection.querySelector('[data-booking-service]');
      const serviceButtonsRoot = selection.querySelector('[data-booking-service-buttons]');
      const breedSearch = selection.querySelector('[data-booking-search]');
      const coatFilter = selection.querySelector('[data-booking-coat-filter]');
      const coatTypes = new Map();
      bookingCatalog.categories.forEach(category => {
        const coat = category.source.coatType;
        if (coat && !coatTypes.has(coat)) coatTypes.set(coat, category.title);
      });
      coatTypes.forEach((title, coat) => {
        const option = document.createElement('option');
        option.value = coat;
        option.textContent = title;
        coatFilter.appendChild(option);
      });
      const priceOutput = selection.querySelector('[data-booking-price]');
      const extrasRoot = selection.querySelector('[data-booking-extras]');
      const clientTypeSelect = selection.querySelector('[data-booking-client-type]');
      const coatConditionSelect = selection.querySelector('[data-booking-coat-condition]');
      const behaviorSelect = selection.querySelector('[data-booking-behavior]');
      const timingOutput = selection.querySelector('[data-booking-timing]');
      const allBreeds = bookingCatalog.categories.flatMap(category =>
        category.breeds.map(breed => ({ ...breed, categoryTitle: category.title }))
      );

      const renderTimingPreview = () => {
        const timing = getSelectedTiming();
        if (!state.selectedServiceId || !state.clientType || !state.coatCondition || !state.behavior) {
          timingOutput.textContent = bookingRiskCopy.requestNote;
          return;
        }

        timingOutput.replaceChildren();
        const duration = document.createElement('strong');
        duration.textContent = bookingRiskCopy.duration(timing.estimatedMinutes);
        const ending = document.createElement('span');
        ending.textContent = ` ${bookingRiskCopy.endingHint}`;
        timingOutput.append(duration, ending);
      };

      const syncRiskSelection = () => {
        state.clientType = clientTypeSelect?.value || '';
        state.coatCondition = coatConditionSelect?.value || '';
        state.behavior = behaviorSelect?.value || '';
        syncHiddenFields();
        renderTimingPreview();
        resetSummaryConfirmation();
        clearValidationMessage();
        if (state.selectedDate) {
          state.busyIntervals = [];
          state.availabilityConfigured = false;
          renderTimeSlots();
          loadDateAvailability(state.selectedDate);
        }
      };

      if (isPriceFlow && state.priceSelectionActive) {
        const context = document.createElement('section');
        context.className = 'booking-selection__context';
        context.dataset.bookingSelectedContext = '';
        const heading = document.createElement('h4');
        heading.textContent = flowCopy.selection;
        const breed = document.createElement('p');
        breed.textContent = bookingCatalog.getBreed(state.selectedBreedId)?.label || state.selectedPetBreedLabel;
        breed.hidden = !breed.textContent;
        const services = document.createElement('p');
        services.textContent = state.selectedService;
        const price = document.createElement('strong');
        setCurrencyText(price, state.selectedPrice);
        context.append(heading, breed, services, price);
        if (state.promotionLabel) {
          const promotion = document.createElement('p');
          promotion.dataset.bookingPromotion = state.promotionKey;
          promotion.textContent = [state.promotionLabel, state.promotionPrice].filter(Boolean).join(' ');
          context.appendChild(promotion);
        }
        const riskFields = selection.querySelector('[data-booking-risk]');
        selection.replaceChildren(context, riskFields, timingOutput);
        clientTypeSelect.value = state.clientType;
        coatConditionSelect.value = state.coatCondition;
        behaviorSelect.value = state.behavior;
        [clientTypeSelect, coatConditionSelect, behaviorSelect].forEach(select => {
          select.addEventListener('change', syncRiskSelection);
          window.refreshSiteSelect?.(select);
        });
        serviceList.appendChild(selection);
        renderTimingPreview();
        return;
      }

      bindBookingBreedPhoto(selection.querySelector('[data-booking-breed-picker]'), breedSelect, bookingCatalog);
      bookingCatalog.categories.forEach(category => {
        if (!category.breeds.length) return;
        const group = document.createElement('optgroup');
        group.label = category.title;
        category.breeds.forEach(breed => {
          const option = document.createElement('option');
          option.value = breed.id;
          option.textContent = breed.label;
          group.appendChild(option);
        });
        breedSelect.appendChild(group);
      });

      const renderServiceButton = (button, service) => {
        const indicator = document.createElement('span');
        indicator.className = 'price-category-modal__service-option-check';
        indicator.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'price-category-modal__service-option-name';
        label.textContent = service.label;
        const price = document.createElement('strong');
        price.textContent = service.price;
        button.setAttribute('aria-label', `${service.label} — ${service.price}`);
        button.append(indicator, label, price);
      };

      const updateSelection = () => {
        const selectedBreed = bookingCatalog.getBreed(breedSelect.value);
        if (!selectedBreed) {
          serviceButtonsRoot.replaceChildren();
          extrasRoot.replaceChildren();
          extrasRoot.hidden = true;
          state.selectedExtras = [];
          selection.querySelector('[data-booking-inclusions]').hidden = true;
          serviceSelect.replaceChildren();
          serviceSelect.disabled = true;
          setCurrencyText(priceOutput, bookingCopy.chooseBreedFirst);
          state.selectedCategoryId = '';
          state.selectedBreedId = '';
          state.selectedServiceId = '';
          state.selectedService = '';
          state.selectedPrice = '';
          state.selectedServiceLabel = '';
          state.selectedPriceOverride = '';
          syncHiddenFields();
          renderTimingPreview();
          return;
        }

        state.selectedCategoryId = selectedBreed.categoryId;
        state.selectedBreedId = selectedBreed.id;
        const services = bookingCatalog.getServices(selectedBreed.categoryId, selectedBreed.id);
        serviceSelect.replaceChildren();
        services.forEach(service => {
          const option = document.createElement('option');
          option.value = service.id;
          option.textContent = service.label;
          serviceSelect.appendChild(option);
        });
        serviceSelect.disabled = services.length === 0;

        const selectedServiceId = services.some(service => service.id === state.selectedServiceId)
          ? state.selectedServiceId
          : services[0]?.id || '';
        serviceSelect.value = selectedServiceId;
        state.selectedServiceId = selectedServiceId;
        serviceButtonsRoot.replaceChildren();
        services.forEach(service => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'booking-selection__service-button';
          button.setAttribute('aria-pressed', String(service.id === selectedServiceId));
          renderServiceButton(button, service);
          button.addEventListener('click', () => {
            serviceSelect.value = service.id;
            serviceSelect.dispatchEvent(new Event('change', { bubbles: true }));
            serviceButtonsRoot.querySelectorAll('button')[services.indexOf(service)]?.focus({ preventScroll: true });
          });
          serviceButtonsRoot.appendChild(button);
        });

        const quote = bookingCatalog.resolveQuote(
          state.selectedCategoryId,
          state.selectedBreedId,
          state.selectedServiceId
        );
        const extrasCategory = bookingCatalog.categories.find(item => item.id.endsWith('additional-services'));
        const fullCare = quote.service?.key === 'full-groom' || /комплекс|комплексн|komplett|full groom/i.test(quote.service?.label || '');
        const nonDog = /cats|small-animals/.test(selectedBreed.categoryId);
        const categoryRules = quote.category?.source || {};
        const inclusionNote = selection.querySelector('[data-booking-inclusions]');
        inclusionNote.textContent = fullCare ? window.PricePageCatalog?.locales?.[pageLang]?.fullCareIncludedHint || '' : '';
        inclusionNote.hidden = !inclusionNote.textContent;
        const eligibleExtras = (extrasCategory?.services || []).filter(item => {
          if (item.index === 0) return !quote.service?.includesNailTrim;
          if (nonDog) return false;
          if (item.index === 2) return true;
          if (item.index === 3) return categoryRules.additionalServiceGroup === 'small';
          if (item.index === 4) return !fullCare;
          if (item.index === 5) return !fullCare && categoryRules.coatType !== 'wire' && !/wire/.test(selectedBreed.categoryId);
          return false;
        });
        state.selectedExtras = state.selectedExtras.filter(item => eligibleExtras.some(extra => extra.id === item.id));
        extrasRoot.replaceChildren();
        const extrasLegend = document.createElement('legend');
        extrasLegend.textContent = ({ ru: 'Дополнительные услуги (необязательно)', uk: 'Додаткові послуги (необов’язково)', de: 'Zusatzleistungen (optional)', en: 'Additional services (optional)' })[pageLang];
        extrasRoot.appendChild(extrasLegend);
        extrasRoot.hidden = !eligibleExtras.length;
        eligibleExtras.forEach(extra => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'booking-selection__service-button';
          button.dataset.bookingExtra = extra.id;
          const selected = state.selectedExtras.some(item => item.id === extra.id);
          button.setAttribute('aria-pressed', String(selected));
          renderServiceButton(button, extra);
          button.addEventListener('click', () => {
            state.selectedExtras = selected ? state.selectedExtras.filter(item => item.id !== extra.id) : [...state.selectedExtras, extra];
            updateSelection();
            Array.from(extrasRoot.querySelectorAll('[data-booking-extra]'))
              .find(item => item.dataset.bookingExtra === String(extra.id))?.focus({ preventScroll: true });
            resetSummaryConfirmation();
            if (state.selectedDate) renderTimeSlots();
          });
          extrasRoot.appendChild(button);
        });
        state.selectedService = state.selectedServiceLabel || quote.label;
        state.selectedPrice = state.selectedPriceOverride || quote.price;
        if (state.selectedExtras.length) {
          state.selectedService += ` + ${state.selectedExtras.map(item => item.label).join(' + ')}`;
          state.selectedPrice += ` + ${state.selectedExtras.map(item => item.price).join(' + ')}`;
        }
        const displayedPrice = state.selectedPrice;
        setCurrencyText(
          priceOutput,
          displayedPrice ? `${bookingCopy.priceLabel}: ${displayedPrice}` : bookingCopy.noServiceForBreed
        );
        syncHiddenFields();
        renderTimingPreview();
        window.HundesalonNavPill?.scan?.(selection);
      };

      const initialBreed = allBreeds.some(breed => breed.id === state.selectedBreedId)
        ? state.selectedBreedId
        : allBreeds[0]?.id || '';
      breedSelect.value = initialBreed;
      let breedQuery = '';
      const filterBreeds = () => {
        const previous = breedSelect.value;
        const selectedOption = breedSelect.selectedOptions[0];
        const query = breedQuery;
        breedSelect.replaceChildren();
        bookingCatalog.categories.forEach(category => {
          if (coatFilter.value && category.source.coatType !== coatFilter.value) return;
          const matches = category.breeds
            .map(breed => ({ breed, score: window.PriceBookingCatalog.breedSearchScore(breed.label, query, pageLang) }))
            .filter(result => Number.isFinite(result.score))
            .sort((left, right) => left.score - right.score)
            .map(result => result.breed);
          if (!matches.length) return;
          const group = document.createElement('optgroup');
          group.label = category.title;
          matches.forEach(breed => {
            const option = document.createElement('option');
            option.value = breed.id;
            option.textContent = breed.label;
            group.appendChild(option);
          });
          breedSelect.appendChild(group);
        });
        const keepsSelection = [...breedSelect.options].some(option => option.value === previous);
        if (query && !keepsSelection && selectedOption?.value) {
          // Keep the confirmed breed while the visitor looks for a replacement.
          selectedOption.hidden = true;
          breedSelect.prepend(selectedOption);
        }
        if (keepsSelection || (query && selectedOption?.value)) breedSelect.value = previous;
        if (![...breedSelect.options].some(option => !option.hidden)) {
          const option = document.createElement('option');
          option.value = '';
          option.textContent = filterCopy.empty;
          option.disabled = true;
          breedSelect.appendChild(option);
        }
        if (breedSelect.value !== previous) breedSelect.dispatchEvent(new Event('change', { bubbles: true }));
      };
      breedSearch.addEventListener('input', () => {
        breedQuery = breedSearch.value.trim().toLocaleLowerCase(pageLang).replaceAll('ё', 'е');
        filterBreeds();
      });
      breedSearch.addEventListener('site-select:clear-search', () => {
        if (!breedQuery) return;
        breedQuery = '';
        filterBreeds();
      });
      coatFilter.addEventListener('change', filterBreeds);
      clientTypeSelect.value = state.clientType;
      coatConditionSelect.value = state.coatCondition;
      behaviorSelect.value = state.behavior;
      breedSelect.addEventListener('change', () => {
        state.selectedExtras = [];
        state.selectedServiceId = '';
        state.selectedServiceLabel = '';
        state.selectedPriceOverride = '';
        updateSelection();
        resetSummaryConfirmation();
        clearValidationMessage();
        if (state.selectedDate) renderTimeSlots();
      });
      serviceSelect.addEventListener('change', () => {
        state.selectedServiceId = serviceSelect.value;
        state.selectedServiceLabel = '';
        state.selectedPriceOverride = '';
        updateSelection();
        resetSummaryConfirmation();
        clearValidationMessage();
        if (state.selectedDate) renderTimeSlots();
      });
      [clientTypeSelect, coatConditionSelect, behaviorSelect].forEach(select => {
        select?.addEventListener('change', syncRiskSelection);
      });

      serviceList.appendChild(selection);
      if (coatTypes.has(restoredCoat)) {
        coatFilter.value = restoredCoat;
        filterBreeds();
      }
      selection.querySelectorAll('select:not([hidden])').forEach(select => window.refreshSiteSelect?.(select));
      updateSelection();
    };

    const setAvailabilityStatus = (message, stateName = '') => {
      if (!availabilityStatusEl) return;
      availabilityStatusEl.textContent = message;
      availabilityStatusEl.dataset.state = stateName;
      availabilityStatusEl.hidden = !message;
    };

    const loadDateAvailability = async date => {
      if (!date) return;

      const requestId = ++state.availabilityRequestId;
      state.busyIntervals = [];
      state.availabilityConfigured = false;
      setAvailabilityStatus(bookingRiskCopy.availabilityLoading, 'loading');
      renderTimeSlots();

      try {
        const response = await fetch(`/booking-availability?date=${encodeURIComponent(date)}`, {
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success || requestId !== state.availabilityRequestId) {
          throw new Error('Availability lookup unavailable');
        }

        state.busyIntervals = Array.isArray(result.busyIntervals) ? result.busyIntervals : [];
        state.availabilityConfigured = Boolean(result.configured);
        setAvailabilityStatus(
          state.availabilityConfigured ? bookingRiskCopy.requestNote : bookingRiskCopy.availabilityFallback,
          state.availabilityConfigured ? 'configured' : 'fallback'
        );
        renderTimeSlots();
      } catch {
        if (requestId !== state.availabilityRequestId) return;
        state.busyIntervals = [];
        state.availabilityConfigured = false;
        setAvailabilityStatus(bookingRiskCopy.availabilityFallback, 'fallback');
        renderTimeSlots();
      }
    };

    const renderCalendar = () => {
      const today = new Date();
      const normalizedToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);

      let startDayOfWeek = firstDay.getDay();
      let dayNumber = 1;

      if (startDayOfWeek === 0) {
        startDayOfWeek = 7;
      }

      let weekdaysRow = calendarContainer.querySelector('.calendar-weekdays');
      let daysScroll = calendarContainer.querySelector('.calendar-days-scroll');

      if (!weekdaysRow) {
        weekdaysRow = document.createElement('div');
        weekdaysRow.className = 'calendar-weekdays';
        bookingCopy.weekdays.forEach(weekday => {
          const cell = document.createElement('div');
          cell.className = 'calendar-weekday';
          cell.textContent = weekday;
          weekdaysRow.appendChild(cell);
        });
      }

      if (!daysScroll) {
        daysScroll = document.createElement('div');
        daysScroll.className = 'calendar-days-scroll';
        daysScroll.addEventListener('scroll', refreshDatetimeScrollState, { passive: true });
        calendarContainer.append(weekdaysRow, daysScroll);
      }

      const calendar = document.createElement('div');
      calendar.className = 'calendar calendar-days nav-main';
      const dayButtons = [];

      const leadingBlanks = startDayOfWeek - 1;
      const daysInMonth = lastDay.getDate();
      const cellCount = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;

      for (let index = 0; index < cellCount; index += 1) {
        const cell = document.createElement('button');
        cell.type = 'button';

        if (index < leadingBlanks || dayNumber > daysInMonth) {
          cell.className = 'calendar-day is-empty';
          cell.setAttribute('tabindex', '-1');
          cell.setAttribute('aria-hidden', 'true');
          calendar.appendChild(cell);
          continue;
        }

        const date = new Date(today.getFullYear(), today.getMonth(), dayNumber);
        const isoDate = formatLocalDate(date);
        const isPastDay = date < normalizedToday;
        const isActive = state.selectedDate === isoDate;

        cell.className = 'filter-btn calendar-day';
        cell.textContent = String(dayNumber);
        cell.style.setProperty('--calendar-i', String(dayNumber));
        cell.dataset.date = isoDate;
        cell.setAttribute('role', 'tab');
        cell.setAttribute('aria-selected', isActive ? 'true' : 'false');
        if (isActive) {
          cell.classList.add('active');
          cell.setAttribute('aria-current', 'true');
        }

        if (isPastDay) {
          cell.classList.add('is-disabled');
          cell.disabled = true;
        } else {
          cell.addEventListener('click', () => {
            if (cell.classList.contains('active')) {
              return;
            }

            clearBookingPillGroup(dayButtons);
            activateBookingPill(cell);
            state.selectedDate = isoDate;
            state.selectedTime = '';
            state.busyIntervals = [];
            state.availabilityConfigured = false;
            syncHiddenFields();
            resetSummaryConfirmation();
            clearValidationMessage();
            renderTimeSlots();
            updateDatetimeStepState();
            loadDateAvailability(isoDate);
          });
          dayButtons.push(cell);
        }

        calendar.appendChild(cell);
        dayNumber += 1;
      }

      daysScroll.replaceChildren(calendar);
      ensureBookingScrollbars();
      scanBookingNavPills(calendar);
      dayButtons.filter(button => button.classList.contains('active')).forEach(activateBookingPill);
      updateDatetimeStepState();
      window.requestAnimationFrame(refreshBookingScrollbars);
    };

    const renderTimeSlots = () => {
      const timing = getSelectedTiming();
      const timeSlots = bookingCatalog?.getAvailableStartTimes
        ? bookingCatalog.getAvailableStartTimes(state.selectedDate, timing, state.busyIntervals, {
            calendarConfigured: state.availabilityConfigured,
          })
        : [];
      if (timeSlots.length) {
        selectedTimeField.setAttribute('min', timeSlots[0]);
        selectedTimeField.setAttribute('max', timeSlots[timeSlots.length - 1]);
      } else {
        selectedTimeField.removeAttribute('min');
        selectedTimeField.removeAttribute('max');
      }
      // Revalidate a preserved selection only after the calendar lookup has settled.
      if (state.priceSelectionActive && availabilityStatusEl?.dataset.state !== 'loading'
        && state.selectedTime && !timeSlots.includes(state.selectedTime)) {
        state.selectedTime = '';
        syncHiddenFields();
        resetSummaryConfirmation();
      }
      timeSlotsContainer.innerHTML = '';
      const slotButtons = [];

      if (!timeSlots.length) {
        const emptyState = document.createElement('p');
        emptyState.className = 'booking-time-slots-empty';
        emptyState.textContent = state.selectedDate ? bookingRiskCopy.noSafeSlots : bookingCopy.datetimePickDate;
        timeSlotsContainer.appendChild(emptyState);
        if (availabilityStatusEl?.dataset.state !== 'loading') {
          setAvailabilityStatus(
            state.selectedDate ? bookingRiskCopy.noSafeSlots : '',
            state.selectedDate ? 'empty' : ''
          );
        }
        updateDatetimeStepState();
        window.requestAnimationFrame(refreshBookingScrollbars);
        return;
      }

      timeSlots.forEach((time, index) => {
        const button = document.createElement('button');
        const isActive = state.selectedTime === time;

        button.type = 'button';
        button.className = 'filter-btn time-slot';
        button.textContent = time;
        button.style.setProperty('--slot-i', String(index));
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', isActive ? 'true' : 'false');
        if (isActive) {
          button.classList.add('active');
          button.setAttribute('aria-current', 'true');
        }

        button.addEventListener('click', () => {
          if (button.classList.contains('active')) {
            return;
          }

          clearBookingPillGroup(slotButtons);
          activateBookingPill(button);
          state.selectedTime = time;
          syncHiddenFields();
          resetSummaryConfirmation();
          clearValidationMessage();
          updateDatetimeStepState();
        });

        slotButtons.push(button);
        timeSlotsContainer.appendChild(button);
      });

      scanBookingNavPills(timeSlotsContainer);
      slotButtons.filter(button => button.classList.contains('active')).forEach(activateBookingPill);
      updateDatetimeStepState();
      window.requestAnimationFrame(refreshBookingScrollbars);
    };

    const bindNativeBookingFields = () => {
      const today = formatLocalDate(new Date());
      selectedDateField.setAttribute('min', today);

      selectedDateField.addEventListener('change', () => {
        state.selectedDate = selectedDateField.value;
        state.selectedTime = '';
        state.busyIntervals = [];
        state.availabilityConfigured = false;
        resetSummaryConfirmation();
        clearValidationMessage();
        renderCalendar();
        renderTimeSlots();
        if (state.selectedDate) loadDateAvailability(state.selectedDate);
      });

      selectedTimeField.addEventListener('change', () => {
        state.selectedTime = selectedTimeField.value;
        resetSummaryConfirmation();
        clearValidationMessage();
        renderTimeSlots();
      });

      form.querySelectorAll('input, textarea, select').forEach(control => {
        control.addEventListener('input', resetSummaryConfirmation);
        control.addEventListener('change', resetSummaryConfirmation);
      });

      bookingFileInput?.addEventListener('change', () => {
        state.uploadedFileUrl = '';
        state.uploadedFileId = '';
        state.uploadedFileProof = '';
        syncHiddenFields();
        resetSummaryConfirmation();
        clearValidationMessage();
        if (validateBookingFile()) {
          renderFilePreview();
        } else {
          updateBookingFileName();
        }
      });

      updateBookingFileName();
    };

    const resolveServiceFromTrigger = trigger => {
      const wrapper = trigger.closest('.select-btn-wrapper');
      const fromData = wrapper?.dataset.service?.trim();

      if (fromData) return fromData;

      const rowLabel = wrapper?.previousElementSibling?.querySelector('tbody tr td:first-child')?.textContent?.trim();
      return rowLabel || bookingCopy.fallbackService;
    };

    const resolveBookingPreset = trigger => ({
      serviceName:
        trigger.dataset.bookingServiceLabel ||
        (trigger.id === 'open-booking-btn' ? '' : resolveServiceFromTrigger(trigger)),
      categoryId: trigger.dataset.bookingCategory || '',
      breedId: trigger.dataset.bookingBreed || '',
      serviceId: trigger.dataset.bookingService || '',
      price: trigger.dataset.bookingPrice || '',
      serviceLabel: trigger.dataset.bookingServiceLabel || '',
      priceOverride: trigger.dataset.bookingPrice || '',
    });

    const BOOKING_MODAL_OPEN_MS = 860;
    const BOOKING_MODAL_DISMISS_MS = 440;
    let openingTimer = null;
    let closingTimer = null;
    const draftFieldNames = [
      'name', 'email', 'phone', 'message', 'pet_name', 'pet_age', 'pet_sex',
      'pet_tag_number', 'pet_species', 'pet_breed', 'agb_consent', 'privacy_consent',
    ];
    const editableDraftFields = () => draftFieldNames.map(name => form.elements.namedItem(name)).filter(
      field => field instanceof HTMLElement && !field.disabled && !field.readOnly && field.type !== 'hidden'
    );
    const photoModuleUrl = new URL(
      document.querySelector('script[src*="/page-modules.js"]')?.src || '/assets/js/page-modules.js',
      window.location.href
    );
    photoModuleUrl.pathname = photoModuleUrl.pathname.replace(/page-modules\.js$/, 'booking-draft-photo.js');
    const loadDraftPhotoModule = () => import(photoModuleUrl.href);

    const saveBookingDraft = () => {
      if (!draftActive) return;
      const data = {
        step: state.step,
        breedId: state.selectedBreedId,
        serviceId: state.selectedServiceId,
        serviceName: bookingCatalog ? '' : state.selectedService,
        extras: state.selectedExtras.map(extra => extra.id),
        coatFilter: modal.querySelector('[data-booking-coat-filter]')?.value || '',
        date: state.selectedDate,
        time: state.selectedTime,
        clientType: state.clientType,
        coatCondition: state.coatCondition,
        behavior: state.behavior,
        fields: Object.fromEntries(editableDraftFields().map(
          field => [field.name, field.type === 'checkbox' ? field.checked : field.value]
        )),
        paymentChoice: draftPaymentChoice || getPaymentChoice(),
        photoKey: draftPhotoKey,
        checkoutId: draftCheckoutId,
      };
      lastSavedDraft = JSON.stringify(data);
      bookingDraft.save(data);
    };

    const clearDraftPhoto = key => {
      if (!key) return;
      void Promise.resolve(draftPhotoWrite)
        .then(loadDraftPhotoModule)
        .then(store => store.removeDraftPhoto(key))
        .catch(() => {});
    };

    const resetBookingUpload = () => {
      state.uploadedFileUrl = '';
      state.uploadedFileId = '';
      state.uploadedFileProof = '';
      state.uploadSessionId = createUploadSessionId();
    };

    const finishBookingDraft = () => {
      if (!bookingDraft) return;
      const saved = bookingDraft.read();
      draftActive = false;
      minimized = false;
      draftAvailability = null;
      draftPaymentChoice = '';
      draftPhotoRestorePending = false;
      lastSavedDraft = '';
      clearDraftPhoto(draftPhotoKey || (bookingDraft.isCurrent(saved) ? saved.data.photoKey : ''));
      draftPhotoKey = '';
      draftPhotoWrite = null;
      draftCheckoutId = '';
      resetBookingUpload();
      if (bookingDraft.isCurrent(saved)) bookingDraft.clear();
    };

    const saveBookingDraftPhoto = () => {
      if (!draftActive) return;
      clearDraftPhoto(draftPhotoKey);
      const file = bookingFileInput.files?.[0];
      draftPhotoKey = file ? createUploadSessionId() : '';
      draftPhotoRestorePending = false;
      if (file) {
        const key = draftPhotoKey;
        const write = loadDraftPhotoModule().then(store => store.saveDraftPhoto(key, file)).catch(() => false);
        draftPhotoWrite = write;
        void write.then(() => {
          if (draftPhotoWrite === write) draftPhotoWrite = null;
        });
      } else {
        draftPhotoWrite = null;
      }
      saveBookingDraft();
    };

    const restoreBookingDraftPhoto = async key => {
      if (!key || !bookingFileInput) return;
      draftPhotoRestorePending = true;
      try {
        const photo = await (await loadDraftPhotoModule()).readDraftPhoto(key);
        if (!draftActive || draftPhotoKey !== key) return;
        if (!photo) throw new Error('Booking draft photo unavailable');
        const transfer = new window.DataTransfer();
        transfer.items.add(photo);
        bookingFileInput.files = transfer.files;
        renderFilePreview();
      } catch {
        if (!draftActive || draftPhotoKey !== key || !bookingFilePreview) return;
        bookingFilePreview.hidden = false;
        bookingFilePreview.textContent = ({
          ru: 'Прикрепите фото повторно.',
          uk: 'Додайте фото повторно.',
          de: 'Bitte fügen Sie das Foto erneut hinzu.',
          en: 'Please attach the photo again.',
        })[pageLang];
      } finally {
        if (draftPhotoKey === key) draftPhotoRestorePending = false;
      }
    };

    const refreshDraftAvailability = async () => {
      const check = { date: state.selectedDate, time: state.selectedTime };
      draftAvailability = check;
      await loadDateAvailability(check.date);
      if (draftAvailability !== check) return;
      draftAvailability = null;
      if (!draftActive || state.selectedDate !== check.date || state.selectedTime !== check.time || !check.time) return;
      if ([...timeSlotsContainer.querySelectorAll('.time-slot')].some(slot => slot.textContent === check.time)) return;
      state.selectedTime = '';
      syncHiddenFields();
      resetSummaryConfirmation();
      if (state.step === 3) setStep(2, { checkAvailability: false });
      renderTimeSlots();
      if (!minimized) showValidationMessage(bookingCopy.chooseTime, timeSlotsContainer.querySelector('.time-slot'));
      saveBookingDraft();
    };

    const restoreDraftPayment = async choice => {
      const option = [...form.querySelectorAll('input[name="payment_choice"]')].find(input => input.value === choice);
      if (!option) return;
      if (option.disabled && choice === 'online') {
        draftPaymentChoice = choice;
        await bookingPayments?.ready;
        if (!draftActive || draftPaymentChoice !== choice) return;
        draftPaymentChoice = '';
      }
      if (!option.disabled) {
        option.checked = true;
        option.dispatchEvent(new Event('change', { bubbles: true }));
      }
      saveBookingDraft();
    };

    const showBookingModal = (resume = false) => {
      if (closingTimer) {
        window.clearTimeout(closingTimer);
        closingTimer = null;
      }

      savedSiteScrollTop = siteScrollRoot?.scrollTop || 0;
      lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (bookingDraft) bookingDraft.setExpanded(true);
      minimized = false;
      modal.classList.remove('booking-modal-sent', 'is-closing', 'is-alive', 'is-tilting');
      resetBookingTilt();
      lockSiteScroll();
      modal.classList.add('active', 'is-opening');
      modal.setAttribute('aria-hidden', 'false');
      if (isPriceFlow || bookingDraft) modal.inert = false;

      const focusBookingField = () => {
        const panel = panels[state.step];
        getBookingStepEntryFocus(panel, resume ? draftFieldFocus : null)?.focus({ preventScroll: true });
        if (resume && panel) panel.scrollTop = minimizedScrollTop;
      };

      if (openingTimer) window.clearTimeout(openingTimer);
      openingTimer = window.setTimeout(() => {
        modal.classList.remove('is-opening');
        modal.classList.add('is-alive');
        openingTimer = null;
        window.requestAnimationFrame(() => {
          if (modal.classList.contains('is-alive') && !modal.contains(document.activeElement)) focusBookingField();
        });
      }, BOOKING_MODAL_OPEN_MS);

      window.requestAnimationFrame(() => {
        if (!modal.classList.contains('active') || modal.classList.contains('is-closing')) return;
        ensureBookingScrollbars();
        refreshDatetimeScrollState();
        refreshBookingScrollbars();
        sanitizeModalActionButtons();
        scanBookingNavPills(modal);
        focusBookingField();
        keepBookingModalViewportAtTop();
      });
    };

    const openModal = (preset = {}, draft = null) => {
      const target = draft?.step === 3 ? 'contacts' : draft?.step >= 2 ? 'schedule' : 'pet';
      requestBookingAccess(target, () => initializeBooking(preset, draft));
    };

    const initializeBooking = (preset, draft) => {
      if (bookingDraft) {
        form.reset();
        resetBookingUpload();
        renderFilePreview();
      }
      state.step = 1;
      state.selectedCategoryId = preset.categoryId || '';
      state.selectedBreedId = preset.breedId || '';
      state.selectedServiceId = preset.serviceId || '';
      state.selectedExtras = [];
      state.selectedPrice = preset.price || '';
      state.selectedServiceLabel = preset.serviceLabel || '';
      state.selectedPriceOverride = preset.priceOverride || '';
      state.priceSelectionActive = false;
      state.priceSelectionSignature = '';
      state.selectedServiceIds = [];
      state.selectedPetSpecies = '';
      state.selectedPetBreedLabel = '';
      state.promotionKey = '';
      state.promotionLabel = '';
      state.promotionPrice = '';
      state.selectedService = bookingCatalog ? '' : preset.serviceName || state.selectedService;
      state.summaryConfirmed = false;
      if (bookingDraft) {
        draftActive = true;
        draftFieldFocus = null;
        draftPaymentChoice = '';
        draftPhotoKey = typeof draft?.photoKey === 'string' ? draft.photoKey : '';
        draftCheckoutId = typeof draft?.checkoutId === 'string' ? draft.checkoutId : '';
        state.availabilityRequestId++;
        state.busyIntervals = [];
        state.availabilityConfigured = false;
        state.selectedDate = isFutureDate(draft?.date) ? draft.date : '';
        state.selectedTime = state.selectedDate && /^\d{2}:\d{2}$/.test(draft?.time) ? draft.time : '';
        state.clientType = ['new', 'returning'].includes(draft?.clientType) ? draft.clientType : '';
        state.coatCondition = ['good', 'slight_mats', 'many_mats', 'severe_matting'].includes(draft?.coatCondition) ? draft.coatCondition : '';
        state.behavior = ['calm', 'restless', 'very_restless', 'aggressive'].includes(draft?.behavior) ? draft.behavior : '';
        const wantedExtras = new Set(Array.isArray(draft?.extras) ? draft.extras : []);
        const extras = bookingCatalog?.categories.find(category => category.id.endsWith('additional-services'));
        state.selectedExtras = extras?.services.filter(extra => wantedExtras.has(extra.id)) || [];
      }
      clearValidationMessage();
      resetSummaryConfirmation();
      syncHiddenFields();
      setStep(1);
      renderServiceList(draft?.coatFilter);
      if (draft) {
        const canPickDate = state.selectedService && (!bookingCatalog || (state.clientType && state.coatCondition && state.behavior));
        const step = canPickDate && draft.step >= 2 ? (draft.step === 3 && state.selectedTime ? 3 : 2) : 1;
        setStep(step, { checkAvailability: false });
        editableDraftFields().forEach(field => {
          const value = draft.fields?.[field.name];
          if (field.type === 'checkbox') field.checked = value === true;
          else if (typeof value === 'string') {
            field.value = value;
            if (field.tagName === 'SELECT') window.refreshSiteSelect?.(field);
          }
        });
        if (state.selectedDate) void refreshDraftAvailability();
        void restoreBookingDraftPhoto(draftPhotoKey);
        void restoreDraftPayment(draft.paymentChoice);
      }
      showBookingModal();
      saveBookingDraft();
    };

    const resumeBookingDraft = () => {
      if (!bookingDraft || form.hidden || form.inert) return false;
      if (draftActive && modal.classList.contains('active') && !minimized) return true;
      if (minimized) {
        requestBookingAccess(bookingStages[state.step], () => showBookingModal(true));
        return true;
      }
      const saved = bookingDraft.read();
      if (!saved) return false;
      if (!bookingDraft.isCurrent(saved)) {
        window.location.assign(saved.path + '#booking-draft');
        return true;
      }
      const draft = saved.data;
      openModal({ breedId: draft.breedId, serviceId: draft.serviceId, serviceName: draft.serviceName }, draft);
      return true;
    };

    const closeModal = ({ minimize = false } = {}) => {
      if (!modal.classList.contains('active') || modal.classList.contains('is-closing') ||
          bookingSubmissionPending) {
        return;
      }

      pendingBookingAction = null;
      if (openingTimer) {
        window.clearTimeout(openingTimer);
        openingTimer = null;
      }

      minimized = Boolean(minimize && draftActive);
      if (minimized) {
        minimizedScrollTop = panels[state.step]?.scrollTop || 0;
        saveBookingDraft();
      } else {
        if (draftActive) {
          finishBookingDraft();
          form.reset();
          renderFilePreview();
        }
        clearValidationMessage();
        resetSummaryConfirmation();
      }
      modal.classList.remove(
        'booking-modal-sent',
        'is-opening',
        'is-alive',
        'is-tilting',
        'is-step-forward',
        'is-step-back'
      );
      resetBookingTilt();
      modal.classList.add('is-closing');
      modal.setAttribute('aria-hidden', 'true');
      if (bookingDraft) modal.inert = true;
      if (isPriceFlow) {
        modal.inert = true;
        if (stepMotionTimer) window.clearTimeout(stepMotionTimer);
        stepMotionTimer = null;
        modal.classList.remove('is-transitioning');
        delete modal.dataset.bookingDirection;
      }

      closingTimer = window.setTimeout(() => {
        modal.classList.remove('active', 'is-closing');
        closingTimer = null;
        unlockSiteScroll();
        bookingDraft?.setExpanded(false);
        const resumeControl = minimized ? document.querySelector('[data-booking-draft-resume]:not([hidden])') : null;
        (resumeControl || lastFocusedElement)?.focus({ preventScroll: true });
      }, BOOKING_MODAL_DISMISS_MS);
    };

    if (isPriceFlow) {
      window.addEventListener('price:selection-open', () => {
        const alreadyOpen = modal.classList.contains('active') && !modal.classList.contains('is-closing');
        if (closingTimer) window.clearTimeout(closingTimer);
        closingTimer = null;
        if (!alreadyOpen) {
          savedSiteScrollTop = siteScrollRoot?.scrollTop || 0;
          lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          flowScrollPositions.clear();
          flowFocusTargets.clear();
        }
        state.priceSelectionActive = false;
        state.priceSelectionSignature = '';
        modal.inert = false;
        modal.classList.remove('booking-modal-sent', 'is-closing', 'is-tilting');
        resetBookingTilt();
        setStep(0);
        lockSiteScroll();
        modal.classList.add('active', 'is-alive');
        modal.setAttribute('aria-hidden', 'false');
      });
      const startPriceBooking = preset => {
        const serviceIds = [...new Set((Array.isArray(preset.serviceIds)
          ? preset.serviceIds
          : String(preset.serviceIds || preset.serviceId || '').split(','))
          .map(value => String(value).trim()).filter(Boolean))];
        const allServices = bookingCatalog?.categories.flatMap(category => category.services) || [];
        const services = serviceIds.map(id => allServices.find(service => service.id === id));
        if (!serviceIds.length || services.some(service => !service)) {
          showValidationMessage(bookingCopy.chooseService, modal.querySelector('[data-price-modal-booking]'));
          return;
        }
        const signature = JSON.stringify([
          preset.categoryId, preset.breedId, [...serviceIds].sort(), preset.priceOverride || preset.price,
          preset.promotionKey, preset.promotionPrice,
        ]);
        const selectionChanged = signature !== state.priceSelectionSignature;
        if (selectionChanged) {
          state.selectedDate = '';
          state.selectedTime = '';
          state.clientType = '';
          state.coatCondition = '';
          state.behavior = '';
          state.busyIntervals = [];
          state.availabilityConfigured = false;
          state.availabilityRequestId += 1;
          flowScrollPositions.delete(1);
          flowScrollPositions.delete(2);
          flowFocusTargets.delete(1);
          flowFocusTargets.delete(2);
        }
        const primaryService = services.find(service => !service.categoryId.endsWith('additional-services')) || services[0];
        state.priceSelectionActive = true;
        state.priceSelectionSignature = signature;
        state.selectedCategoryId = preset.categoryId || bookingCatalog.getBreed(preset.breedId)?.categoryId || primaryService.categoryId;
        state.selectedBreedId = preset.breedId || '';
        state.selectedServiceId = primaryService.id;
        state.selectedServiceIds = serviceIds;
        state.selectedExtras = services.filter(service => service.id !== primaryService.id);
        state.selectedServiceLabel = preset.serviceLabel || services.map(service => service.label).join(' + ');
        state.selectedService = state.selectedServiceLabel;
        state.selectedPriceOverride = preset.priceOverride || preset.price || '';
        state.selectedPrice = state.selectedPriceOverride || primaryService.price;
        state.selectedPetSpecies = preset.petSpecies || '';
        state.selectedPetBreedLabel = preset.petBreedLabel || '';
        state.promotionKey = preset.promotionKey || '';
        state.promotionLabel = preset.promotionLabel || '';
        state.promotionPrice = preset.promotionPrice || '';
        if (selectionChanged) resetSummaryConfirmation();
        syncHiddenFields();
        renderServiceList();
        setStep(1);
      };
      window.addEventListener('price:booking-start', event => {
        requestBookingAccess('pet', () => startPriceBooking(event.detail || {}), modal.querySelector('[data-price-modal-booking]'));
      });
      window.addEventListener('price:close-request', closeModal);
      modal.addEventListener('keydown', event => {
        if (event.key !== 'Tab' || !modal.classList.contains('active') || modal.inert) return;
        const focusable = getBookingFocusTargets(modal);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (first && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus({ preventScroll: true });
        }
      });
    }

    const moveToDateStep = () => {
      if (!state.selectedService) {
        showValidationMessage(
          bookingCopy.chooseService,
          serviceList.querySelector('[data-booking-service], .service-option')
        );
        return;
      }

      const riskSelection = bookingCatalog
        ? [
            [state.clientType, bookingRiskCopy.clientTypeLabel, '[data-booking-client-type]'],
            [state.coatCondition, bookingRiskCopy.coatLabel, '[data-booking-coat-condition]'],
            [state.behavior, bookingRiskCopy.behaviourLabel, '[data-booking-behavior]'],
          ].find(([, , selector]) => !serviceList.querySelector(selector)?.value)
        : null;
      if (riskSelection) {
        showValidationMessage(
          bookingRiskCopy.chooseField(riskSelection[1]),
          serviceList.querySelector(riskSelection[2])
        );
        return;
      }

      setStep(2);
    };

    const moveToContactStep = () => {
      if (draftAvailability?.date === state.selectedDate) return;
      if (!state.selectedDate) {
        showValidationMessage(
          bookingCopy.chooseDate,
          calendarContainer.querySelector('.calendar-day.active, .calendar-day:not(.is-empty):not(.is-disabled)')
        );
        return;
      }

      if (!isFutureDate(state.selectedDate)) {
        showValidationMessage(bookingCopy.dateInPast, selectedDateField);
        return;
      }

      if (!state.selectedTime) {
        showValidationMessage(
          bookingCopy.chooseTime,
          timeSlotsContainer.querySelector('.time-slot.active, .time-slot')
        );
        return;
      }

      setStep(3);
    };

    openTriggers.forEach(trigger => {
      trigger.addEventListener('click', event => {
        if (isPriceFlow && trigger.matches('[data-price-modal-booking]')) return;
        if (trigger.getAttribute('aria-disabled') === 'true') {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        if (!resumeBookingDraft()) openModal(resolveBookingPreset(trigger));
      });
    });

    nextStep1?.addEventListener('click', () => navigateToStep(2));
    nextStep2?.addEventListener('click', () => navigateToStep(3));
    prevStep2?.addEventListener('click', () => navigateToStep(1));
    prevStep3?.addEventListener('click', () => navigateToStep(2));
    closeTriggers.forEach(trigger => {
      trigger.addEventListener('click', () => {
        if (isPriceFlow && state.priceSelectionActive && trigger.closest('#step-1')) {
          setStep(0);
        } else {
          closeModal();
        }
      });
    });
    const dismissBookingWindow = () => {
      if (draftPhotoWrite && draftActive) {
        const key = draftPhotoKey;
        void draftPhotoWrite.then(() => {
          if (draftActive && draftPhotoKey === key) closeModal({ minimize: true });
        });
      } else {
        closeModal({ minimize: Boolean(bookingDraft) });
      }
    };
    minimizeControl?.addEventListener('click', dismissBookingWindow);
    closeControl?.addEventListener('click', () => closeModal());
    closeControl?.addEventListener('keydown', event => {
      if (closeControl.tagName !== 'BUTTON' && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        closeModal();
      }
    });

    modal.addEventListener('click', event => {
      if (event.target === modal) {
        dismissBookingWindow();
      }
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.defaultPrevented && modal.classList.contains('active')) {
        dismissBookingWindow();
      }
    });

    const previewBooking = form.hasAttribute('data-preview-booking');
    const previewWalkthrough = form.dataset.previewWalkthrough === 'true' ||
      document.documentElement.dataset.previewLocalBooking === 'true';
    if (previewWalkthrough && !previewBooking) {
      const hint = form.querySelector('[data-booking-payment-note]');
      if (hint) hint.textContent = bookingCopy.paymentUnavailable;
    }
    const bookingPayments = previewBooking || previewWalkthrough ? null : initBookingPayments(form, {
      modal, showValidationMessage, resetSummaryConfirmation,
      onCheckout: orderId => {
        if (!draftActive) return;
        draftCheckoutId = orderId;
        saveBookingDraft();
      },
      onPaid: orderId => {
        if (draftActive && draftCheckoutId !== orderId) return;
        const saved = bookingDraft?.read();
        if (!saved || saved.data.checkoutId !== orderId || !bookingDraft.isCurrent(saved)) return;
        finishBookingDraft();
        closeModal();
      },
    });
    let bookingSubmissionPending = false;

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (previewBooking || bookingSubmissionPending || pendingBookingAction || openingNotice?.open) return;
      if (draftAvailability?.date === state.selectedDate) {
        showValidationMessage(bookingRiskCopy.availabilityLoading);
        return;
      }
      if (draftPhotoRestorePending) return;
      clearValidationMessage();
      syncHiddenFields();

      if (!state.selectedService) {
        setStep(1);
        showValidationMessage(
          bookingCopy.chooseService,
          serviceList.querySelector('[data-booking-service], .service-option')
        );
        return;
      }

      if (!state.selectedDate) {
        setStep(2);
        showValidationMessage(
          bookingCopy.chooseDate,
          calendarContainer.querySelector('.calendar-day.active, .calendar-day:not(.is-empty):not(.is-disabled)')
        );
        return;
      }

      if (!isFutureDate(state.selectedDate)) {
        setStep(2);
        showValidationMessage(bookingCopy.dateInPast, selectedDateField);
        return;
      }

      if (!state.selectedTime) {
        setStep(2);
        showValidationMessage(
          bookingCopy.chooseTime,
          timeSlotsContainer.querySelector('.time-slot.active, .time-slot')
        );
        return;
      }

      const nameValue = form.querySelector('input[name="name"]')?.value?.trim() ?? '';
      const emailValue = form.querySelector('input[name="email"]')?.value?.trim() ?? '';
      const phoneValue = form.querySelector('input[name="phone"]')?.value?.trim() ?? '';

      if (!nameValue || !emailValue || !phoneValue) {
        setStep(3);
        showValidationMessage(
          bookingCopy.chooseContact,
          form.querySelector(
            !nameValue ? 'input[name="name"]' : !emailValue ? 'input[name="email"]' : 'input[name="phone"]'
          )
        );
        return;
      }

      if (!validateBookingFile()) {
        setStep(3);
        return;
      }

      if (privacyInput && !privacyInput.checked) {
        setStep(3);
        showValidationMessage(bookingCopy.choosePrivacy, privacyInput);
        return;
      }

      if (agbInput && !agbInput.checked) {
        setStep(3);
        showValidationMessage(bookingCopy.chooseAgb, agbInput);
        return;
      }

      if (!state.summaryConfirmed) {
        renderBookingSummary({ nameValue, emailValue, phoneValue });
        state.summaryConfirmed = true;
        const submitBtn = form.querySelector('[type="submit"]');
        if (submitBtn) {
          submitBtn.dataset.originalText = submitBtn.dataset.originalText || submitBtn.textContent;
          submitBtn.textContent = getPaymentChoice() === 'online'
            ? bookingCopy.paymentContinue.replace('{amount}', bookingPayments?.label() || '')
            : bookingCopy.summaryConfirm;
        }
        window.requestAnimationFrame(() => bookingSummary?.focus?.({ preventScroll: true }));
        return;
      }

      const submitBtn = form.querySelector('[type="submit"]');
      const wasSubmitDisabled = submitBtn?.disabled ?? false;
      bookingSubmissionPending = true;
      if (submitBtn) submitBtn.disabled = true;

      try {
        const stage = await readBookingAvailability();
        if (!allowBookingStage(stage, 'submit', submitBtn) || !state.summaryConfirmed || previewWalkthrough) return;
        const uploadedOk = await ensureBookingFileUploaded();
        if (!state.summaryConfirmed) return;
        if (!uploadedOk) {
          setStep(3);
          showValidationMessage(bookingCopy.fileUploadFailed, bookingFileInput);
          return;
        }

        const paymentChoice = getPaymentChoice();
        if (paymentChoice === 'online') {
          await bookingPayments.submit(submitBtn, () => state.summaryConfirmed);
          return;
        }

        const sent = await submitSendmailForm(form, submitBtn);
        if (sent) {
          finishBookingDraft();
          modal.classList.add('booking-modal-sent');
          try {
            window.hundesalonTrackConversion?.({ currency: 'EUR' });
          } catch {
            /* ignore */
          }
          state.selectedService = '';
          state.selectedDate = '';
          state.selectedTime = '';
          state.clientType = '';
          state.coatCondition = '';
          state.behavior = '';
          state.busyIntervals = [];
          state.availabilityConfigured = false;
          state.summaryConfirmed = false;
          if (!bookingDraft) resetBookingUpload();
          syncHiddenFields();
          resetSummaryConfirmation();
          renderFilePreview();
        }
      } finally {
        bookingSubmissionPending = false;
        if (submitBtn) submitBtn.disabled = wasSubmitDisabled;
      }
    });

    bindNativeBookingFields();
    if (bookingDraft) {
      bookingFileInput?.addEventListener('change', saveBookingDraftPhoto);
      const detachCheckoutFromDraft = () => {
        if (!draftActive || !draftCheckoutId) return;
        draftCheckoutId = '';
        saveBookingDraft();
      };
      form.addEventListener('change', event => {
        if (event.target.name === 'payment_choice') draftPaymentChoice = '';
      });
      form.addEventListener('input', detachCheckoutFromDraft);
      modal.addEventListener('change', event => {
        if (event.target.name !== 'payment_choice' || event.isTrusted) detachCheckoutFromDraft();
      });
      modal.addEventListener('click', event => {
        if (event.target.closest('[data-booking-extra], .calendar-day, .time-slot')) detachCheckoutFromDraft();
      });
      modal.addEventListener('focusin', event => {
        if (panels[state.step]?.contains(event.target)) draftFieldFocus = event.target;
      });
      document.addEventListener('booking-draft:resume', event => {
        if (resumeBookingDraft()) event.preventDefault();
      });
      window.addEventListener('pagehide', saveBookingDraft);
      window.addEventListener('pageshow', event => {
        if (!event.persisted || !draftActive) return;
        const saved = bookingDraft.read();
        if (bookingDraft.isCurrent(saved) && JSON.stringify(saved.data) === lastSavedDraft) return;
        // Back/forward can bring back the old DOM after the draft was edited on another history entry.
        draftActive = false;
        minimized = false;
        draftAvailability = null;
        draftPhotoRestorePending = false;
        state.availabilityRequestId++;
        if (modal.classList.contains('active')) {
          window.clearTimeout(openingTimer);
          window.clearTimeout(closingTimer);
          openingTimer = null;
          closingTimer = null;
          modal.classList.remove('active', 'is-alive', 'is-opening', 'is-closing');
          modal.setAttribute('aria-hidden', 'true');
          modal.inert = true;
          unlockSiteScroll();
        }
        bookingDraft.setExpanded(false);
      });
    }
    updateDatetimeStepState();
    scanBookingNavPills(modal);
    scanBookingNavPills(document);

    if (!isPriceFlow && ['#open-booking-btn', '#booking-draft'].includes(window.location.hash)) {
      const openDirectBooking = () => {

        if (form.hidden || form.inert) return;
        if (window.location.hash === '#booking-draft') {
          resumeBookingDraft();
          return;
        }
        const bookingButton = document.querySelector(
          'button#open-booking-btn:not(:disabled, [aria-disabled="true"], [hidden], [inert])'
        );
        if (!bookingButton) return;
        bookingButton.click();
        lastFocusedElement = bookingButton;
      };
      const openAfterEntrance = () => {
        if (window.NikaSiteLoader?.active) {
          void window.NikaSiteLoader.ready.then(openDirectBooking);
        } else {
          openDirectBooking();
        }
      };
      if (!window.NikaSiteLoader && document.querySelector('script[src*="/site-loader.js"]') &&
          document.readyState !== 'complete') {
        window.addEventListener('load', openAfterEntrance, { once: true });
      } else {
        openAfterEntrance();
      }
    }

  };

  const initPriceConfigurator = () => {
    if (document.body.classList.contains('price-page')) {
      document.querySelectorAll('.table-wrapper table').forEach(table => {
        const headers = Array.from(table.querySelectorAll('thead th')).map(cell => cell.textContent.trim());
        table.querySelectorAll('tbody tr').forEach(row => {
          Array.from(row.children).forEach((cell, index) => {
            if (cell instanceof HTMLElement) {
              cell.dataset.label = headers[index] || '';
            }
          });
        });
      });
    }

    const root = document.querySelector('[data-price-configurator]');
    if (!root) return;

    const serviceSelect = root.querySelector('[data-price-service-select]');
    const optionSelect = root.querySelector('[data-price-option-select]');
    const resultTitle = root.querySelector('[data-price-result-title]');
    const resultPrice = root.querySelector('[data-price-result-price]');
    const resultDescription = root.querySelector('[data-price-result-description]');
    const resultNote = root.querySelector('[data-price-result-note]');
    const buttonWrapper = root.querySelector('[data-price-booking-wrapper]');
    const bookingButton = root.querySelector('.select-service-btn');

    if (
      !serviceSelect ||
      !optionSelect ||
      !resultTitle ||
      !resultPrice ||
      !resultDescription ||
      !resultNote ||
      !buttonWrapper ||
      !bookingButton
    ) {
      return;
    }

    root.querySelector('[data-price-kicker]')?.replaceChildren(priceCopy.kicker);
    root.querySelector('[data-price-title]')?.replaceChildren(priceCopy.title);
    root.querySelector('[data-price-lead]')?.replaceChildren(priceCopy.lead);
    root.querySelector('[data-price-label-service]')?.replaceChildren(priceCopy.labels.service);
    root.querySelector('[data-price-label-option]')?.replaceChildren(priceCopy.labels.option);
    root.querySelector('[data-price-label-price]')?.replaceChildren(priceCopy.labels.price);
    root.querySelector('[data-price-label-description]')?.replaceChildren(priceCopy.labels.description);
    root.querySelector('[data-price-label-note]')?.replaceChildren(priceCopy.labels.note);
    bookingButton.textContent = priceCopy.labels.button;

    const servicesByKey = new Map(priceCopy.services.map(service => [service.key, service]));

    const renderEmptyState = () => {
      resultTitle.textContent = priceCopy.labels.emptyTitle;
      setCurrencyText(resultPrice, priceCopy.labels.emptyPrice);
      resultDescription.textContent = '';
      resultNote.textContent = '';
      buttonWrapper.dataset.service = '';
      bookingButton.disabled = true;
    };

    const renderSelection = () => {
      const service = servicesByKey.get(serviceSelect.value);
      const breed = priceCopy.findBreed?.(priceCopy.breedGroups, optionSelect.value);

      if (!service || !breed) {
        renderEmptyState();
        return;
      }

      if (!service.groups.includes(breed.group)) {
        resultTitle.textContent = priceCopy.labels.emptyTitle;
        setCurrencyText(resultPrice, priceCopy.labels.mismatch);
        resultDescription.textContent = '';
        setCurrencyText(resultNote, service.note);
        buttonWrapper.dataset.service = '';
        bookingButton.disabled = true;
        return;
      }

      const quote = priceCopy.resolveQuote?.(service, breed, pageLang) || {};
      resultTitle.textContent = `${service.label}: ${breed.label}`;
      setCurrencyText(resultPrice, quote.price || priceCopy.labels.emptyPrice);
      resultDescription.textContent = quote.description || service.description || '';
      setCurrencyText(resultNote, service.note);
      buttonWrapper.dataset.service = `${service.bookingService} — ${breed.label}`;
      bookingButton.disabled = !quote.price;
    };

    const populateBreeds = serviceKey => {
      const service = servicesByKey.get(serviceKey);
      optionSelect.innerHTML = '';

      if (!service || !priceCopy.breedGroups) {
        renderEmptyState();
        optionSelect.disabled = true;
        return;
      }

      const groupOrder = window.PriceCatalog?.GROUP_ORDER || ['dogs', 'cats', 'others'];
      let hasOptions = false;

      groupOrder.forEach(groupKey => {
        if (!service.groups.includes(groupKey)) return;
        const group = priceCopy.breedGroups[groupKey];
        if (!group?.items?.length) return;

        const optgroup = document.createElement('optgroup');
        optgroup.label = group.label;

        group.items.forEach(item => {
          const optionEl = document.createElement('option');
          optionEl.value = priceCopy.breedValue(item);
          optionEl.textContent = item.label;
          if (item.isOther) {
            optionEl.dataset.other = 'true';
            optionEl.className = 'site-select-option-other';
          }
          optgroup.append(optionEl);
          hasOptions = true;
        });

        optionSelect.append(optgroup);
      });

      optionSelect.disabled = !hasOptions;
      if (hasOptions) {
        optionSelect.selectedIndex = 0;
      }
      window.refreshSiteSelect?.(optionSelect);
      renderSelection();
    };

    serviceSelect.innerHTML = '';
    priceCopy.services.forEach(service => {
      const optionEl = document.createElement('option');
      optionEl.value = service.key;
      optionEl.textContent = service.label;
      serviceSelect.append(optionEl);
    });
    serviceSelect.value = servicesByKey.has('full-groom') ? 'full-groom' : priceCopy.services[0]?.key || '';
    window.refreshSiteSelect?.(serviceSelect);

    serviceSelect.addEventListener('change', () => populateBreeds(serviceSelect.value));
    optionSelect.addEventListener('change', renderSelection);

    populateBreeds(serviceSelect.value);
    root.setAttribute('data-price-ready', 'true');
  };

  guardBookingEntries();
  initSendmailForms();
  initMessageDraftTools();
  initSmoothHashLinks();
  const initPageSelectors = () => {
    initPriceConfigurator();
    const paymentReturnMount = document.querySelector('[data-booking-payment-return]');
    if (paymentReturnMount) initBookingPayments(null, { returnMount: paymentReturnMount });
    else initBookingModal();
  };
  if (window.HundesalonSiteSelectReady) void window.HundesalonSiteSelectReady.then(initPageSelectors);
  else initPageSelectors();
});
