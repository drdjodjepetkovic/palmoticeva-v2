import type { LanguageCode } from '@/types/content';

export interface PrepChecklistItem {
  id: string;
  text: Record<LanguageCode, string>;
}

export interface PrepChecklist {
  id: string;
  badge: Record<LanguageCode, string>;
  title: Record<LanguageCode, string>;
  subtitle: Record<LanguageCode, string>;
  bookingService: Record<LanguageCode, string>;
  items: PrepChecklistItem[];
}

export const PREP_CHECKLISTS: PrepChecklist[] = [
  {
    id: 'ginekologija-papa',
    badge: {
      'se-lat': 'Najčešće',
      se: 'Најчешће',
      en: 'Most common',
      ru: 'Чаще всего',
    },
    title: {
      'se-lat': 'Ginekološki pregled & PAPA test',
      se: 'Гинеколошки преглед и ПАПА тест',
      en: 'Gynecological Exam & PAP Smear',
      ru: 'Гинекологический осмотр и ПАП-тест',
    },
    subtitle: {
      'se-lat': 'Optimalna priprema za pouzdan PAPA bris i kolposkopiju',
      se: 'Оптимална припрема за поуздан ПАПА брис и колпоскопију',
      en: 'Optimal preparation for accurate PAP smear & exam results',
      ru: 'Оптимальная подготовка к осмотру и ПАП-тесту',
    },
    bookingService: {
      'se-lat': 'Kompletan pregled',
      se: 'Комплетан преглед',
      en: 'Complete exam',
      ru: 'Полный осмотр',
    },
    items: [
      {
        id: 'papa-1',
        text: {
          'se-lat': 'Zakažite pregled van menstrualnog krvarenja (idealno 10–18. dan ciklusa).',
          se: 'Закажите преглед ван менструалног крварења (идеално 10–18. дан циклуса).',
          en: 'Schedule outside menstrual bleeding (ideally cycle days 10–18).',
          ru: 'Запишитесь вне менструации (оптимально на 10–18 день цикла).',
        },
      },
      {
        id: 'papa-2',
        text: {
          'se-lat': '24–48 sati pre pregleda izbegavajte seksualne odnose, vaginalete, kreme i ispiranja.',
          se: '24–48 сати пре прегледа избегавајте сексуалне односе, вагиналете, креме и испирања.',
          en: 'Avoid intercourse, vaginal suppositories, creams, or douching for 24–48 hours before.',
          ru: 'За 24–48 часов избегайте половых контактов, свечей, кремов и спринцеваний.',
        },
      },
      {
        id: 'papa-3',
        text: {
          'se-lat': 'Ispraznite mokraćnu bešiku neposredno pre ulaska u ordinaciju.',
          se: 'Испразните мокраћну бешику непосредно пре уласка у ординацију.',
          en: 'Empty your bladder just before entering the exam room.',
          ru: 'Опорожните мочевой пузырь непосредственно перед осмотром.',
        },
      },
      {
        id: 'papa-4',
        text: {
          'se-lat': 'Ponesite prethodne ginekološke i PAPA nalaze (ili ih pogledajte u „Moji nalazi“).',
          se: 'Понесите претходне гинеколошке и ПАПА налазе (или их погледајте у „Моји налази“).',
          en: 'Bring previous gynecology & PAP reports (or view them in "My Results").',
          ru: 'Возьмите предыдущие результаты (или откройте их в «Мои анализы»).',
        },
      },
      {
        id: 'papa-5',
        text: {
          'se-lat': 'Proverite datum poslednje menstruacije u kalendaru (ponesite gotovinu u RSD).',
          se: 'Проверите датум последње менструације у календару (понесите готовину у РСД).',
          en: 'Note your last period date in the calendar (clinic payment is cash RSD only).',
          ru: 'Уточните дату последней менструации в календаре (оплата наличными в RSD).',
        },
      },
    ],
  },
  {
    id: 'ultrazvuk',
    badge: {
      'se-lat': 'Dijagnostika',
      se: 'Дијагностика',
      en: 'Imaging',
      ru: 'Диагностика',
    },
    title: {
      'se-lat': 'Ginekološki i trudnički ultrazvuk',
      se: 'Гинеколошки и труднички ултразвук',
      en: 'Gynecological & Pregnancy Ultrasound',
      ru: 'Гинекологическое УЗИ и УЗИ беременности',
    },
    subtitle: {
      'se-lat': 'Priprema za transvaginalni ili abdominalni 4D pregled',
      se: 'Припрема за трансвагинални или абдоминални 4Д преглед',
      en: 'Preparation for transvaginal or abdominal ultrasound',
      ru: 'Подготовка к трансвагинальному или абдоминальному УЗИ',
    },
    bookingService: {
      'se-lat': 'Ultrazvučni pregled',
      se: 'Ултразвучни преглед',
      en: 'Ultrasound exam',
      ru: 'УЗИ обследование',
    },
    items: [
      {
        id: 'uz-1',
        text: {
          'se-lat': 'Za transvaginalni ultrazvuk (standardni ginekološki): bešika treba da bude prazna.',
          se: 'За трансвагинални ултразвук (стандардни гинеколошки): бешика треба да буде празна.',
          en: 'For transvaginal ultrasound: your bladder should be empty.',
          ru: 'Для трансвагинального УЗИ: мочевой пузырь должен быть пустым.',
        },
      },
      {
        id: 'uz-2',
        text: {
          'se-lat': 'Za abdominalni ultrazvuk (preko stomaka): popijte 2–3 čaše vode sat vremena ranije.',
          se: 'За абдоминални ултразвук (преко стомака): попијте 2–3 чаше воде сат времена раније.',
          en: 'For abdominal ultrasound: drink 2–3 glasses of water 1 hour before.',
          ru: 'Для абдоминального УЗИ: выпейте 2–3 стакана воды за час до приема.',
        },
      },
      {
        id: 'uz-3',
        text: {
          'se-lat': 'Obucite udobnu dvodelnu garderobu za lakši pregled.',
          se: 'Обуците удобну дводелну гардеробу за лакши преглед.',
          en: 'Wear comfortable two-piece clothing for easier access.',
          ru: 'Наденьте удобную одежду из двух частей.',
        },
      },
      {
        id: 'uz-4',
        text: {
          'se-lat': 'Ponesite prethodne UZ slike i izveštaje (ili trudničku dokumentaciju).',
          se: 'Понесите претходне УЗ слике и извештаје (или трудничку документацију).',
          en: 'Bring prior ultrasound reports or pregnancy records.',
          ru: 'Возьмите предыдущие снимки УЗИ и выписки.',
        },
      },
    ],
  },
  {
    id: 'brisevi-pcr',
    badge: {
      'se-lat': 'Laboratorija',
      se: 'Лабораторија',
      en: 'Lab swabs',
      ru: 'Анализы',
    },
    title: {
      'se-lat': 'Mikrobiološki brisevi & PCR testovi',
      se: 'Микробиолошки брисеви и PCR тестови',
      en: 'Microbiological Swabs & PCR Panels',
      ru: 'Микробиологические мазки и ПЦР',
    },
    subtitle: {
      'se-lat': 'Kako da rezultati briseva budu 100% pouzdani',
      se: 'Како да резултати брисева буду 100% поуздани',
      en: 'How to ensure accurate swab & PCR test results',
      ru: 'Как обеспечить максимальную точность анализов',
    },
    bookingService: {
      'se-lat': 'Brisevi / PAPA',
      se: 'Брисеви / ПАПА',
      en: 'Swabs / PAP test',
      ru: 'Мазки / ПАП-тест',
    },
    items: [
      {
        id: 'br-1',
        text: {
          'se-lat': 'Najmanje 7 dana bez oralnih antibiotika ili lokalnih vaginaleta (osim ako lekar ne kaže drugačije).',
          se: 'Најмање 7 дана без оралних антибиотика или локалних вагиналета (осим ако лекар не каже другачије).',
          en: 'At least 7 days off oral antibiotics or vaginal suppositories (unless advised otherwise).',
          ru: 'Минимум 7 дней без антибиотиков и вагинальных свечей (если врач не указал иначе).',
        },
      },
      {
        id: 'br-2',
        text: {
          'se-lat': '48 sati pre uzimanja brisa bez odnosa i vaginalnog ispiranja.',
          se: '48 сати пре узимања бриса без односа и вагиналног испирања.',
          en: 'Avoid intercourse and vaginal douching for 48 hours prior.',
          ru: 'За 48 часов исключите половые контакты и спринцевания.',
        },
      },
      {
        id: 'br-3',
        text: {
          'se-lat': 'Na dan pregleda obavite samo uobičajenu spoljašnju higijenu mlakom vodom.',
          se: 'На дан прегледа обавите само уобичајену спољашњу хигијену млаком водом.',
          en: 'On the exam day, perform gentle external washing with warm water only.',
          ru: 'В день приема проведите только обычную внешнюю гигиену теплой водой.',
        },
      },
      {
        id: 'br-4',
        text: {
          'se-lat': 'Ne mokrite 1–2 sata pre uzimanja uretralnog/PCR brisa na hlamidiju, mikoplazmu i ureaplazmu.',
          se: 'Не мокрите 1–2 сата пре узимања уретралног/PCR бриса на хламидију, микоплазму и уреаплазму.',
          en: 'Avoid urinating for 1–2 hours before Chlamydia/Mycoplasma/Ureaplasma PCR swabs.',
          ru: 'Не мочитесь за 1–2 часа до ПЦР-мазка на хламидии, микоплазму и уреаплазму.',
        },
      },
    ],
  },
  {
    id: 'kolposkopija',
    badge: {
      'se-lat': 'Prevencija',
      se: 'Превенција',
      en: 'Prevention',
      ru: 'Профилактика',
    },
    title: {
      'se-lat': 'Kolposkopija & biopsija grlića',
      se: 'Колпоскопија и биопсија грлића',
      en: 'Colposcopy & Cervical Biopsy',
      ru: 'Кольпоскопия и биопсия шейки матки',
    },
    subtitle: {
      'se-lat': 'Brza, bezbolna dijagnostika grlića materice',
      se: 'Брза, безболна дијагностика грлића материце',
      en: 'Gentle, precise cervical examination',
      ru: 'Точная и щадящая диагностика шейки матки',
    },
    bookingService: {
      'se-lat': 'Kompletan pregled',
      se: 'Комплетан преглед',
      en: 'Complete exam',
      ru: 'Полный осмотр',
    },
    items: [
      {
        id: 'kol-1',
        text: {
          'se-lat': 'Pregled zakažite nakon prestanka menstruacije (bez krvarenja).',
          se: 'Преглед закажите након престанка менструације (без крварења).',
          en: 'Schedule after your period has completely finished.',
          ru: 'Запишитесь после полного окончания менструации.',
        },
      },
      {
        id: 'kol-2',
        text: {
          'se-lat': '48 sati bez odnosa, tampona i vaginalnih preparata.',
          se: '48 сати без односа, тампона и вагиналних препарата.',
          en: '48 hours without intercourse, tampons, or vaginal products.',
          ru: '48 часов без половых контактов, тампонов и вагинальных средств.',
        },
      },
      {
        id: 'kol-3',
        text: {
          'se-lat': 'Obavestite lekara ako pijete lekove za razređivanje krvi ili ste trudni.',
          se: 'Обавестите лекара ако пијете лекове за разређивање крви или сте трудни.',
          en: 'Inform the doctor if you take blood thinners or may be pregnant.',
          ru: 'Сообщите врачу, если принимаете антикоагулянты или беременны.',
        },
      },
      {
        id: 'kol-4',
        text: {
          'se-lat': 'Ponesite dnevni uložak (nakon pregleda može se javiti blago prebojavanje od rastvora).',
          se: 'Понесите дневни уложак (након прегледа може се јавити благо пребојавање од раствора).',
          en: 'Bring a panty liner (mild staining from diagnostic solution is normal).',
          ru: 'Возьмите ежедневную прокладку (возможно легкое окрашивание раствором).',
        },
      },
    ],
  },
  {
    id: 'histeroskopija-intervencija',
    badge: {
      'se-lat': 'Analgosedacija',
      se: 'Аналгоседација',
      en: 'Sedation',
      ru: 'Седация',
    },
    title: {
      'se-lat': 'Histeroskopija / intervencija u analgosedaciji',
      se: 'Хистероскопија / интервенција у аналгоседацији',
      en: 'Hysteroscopy / Minor Procedure with Sedation',
      ru: 'Гистероскопия / процедура под седацией',
    },
    subtitle: {
      'se-lat': 'Obavezni koraci pre ambulantne intervencije u kratkotrajnoj anesteziji',
      se: 'Обавезни кораци пре амбулантне интервенције у краткотрајној анестезији',
      en: 'Essential steps before an outpatient procedure under light sedation',
      ru: 'Обязательные шаги перед амбулаторной процедурой под седацией',
    },
    bookingService: {
      'se-lat': 'Konsultacija',
      se: 'Консултација',
      en: 'Consultation',
      ru: 'Консультация',
    },
    items: [
      {
        id: 'his-1',
        text: {
          'se-lat': 'Minimum 6 sati pre intervencije NE jedite i NE pijte ništa (uključujući vodu i kafu).',
          se: 'Минимум 6 сати пре интервенције НЕ једите и НЕ пијте ништа (укључујући воду и кафу).',
          en: 'Do NOT eat or drink anything (including water/coffee) for at least 6 hours before.',
          ru: 'Минимум за 6 часов НЕ есть и НЕ пить ничего (включая воду и кофе).',
        },
      },
      {
        id: 'his-2',
        text: {
          'se-lat': 'Ponesite sve tražene analize krvi, krvnu grupu i briseve koje je lekar naveo na konsultaciji.',
          se: 'Понесите све тражене анализе крви, крвну групу и брисеве које је лекар навео на консултацији.',
          en: 'Bring all requested blood tests, blood type, and swabs agreed during consultation.',
          ru: 'Возьмите все назначенные анализы крови, группу крови и мазки.',
        },
      },
      {
        id: 'his-3',
        text: {
          'se-lat': 'Organizujte pratnju za povratak kući (ne smete voziti automobil 24h nakon sedacije).',
          se: 'Организујте пратњу за повратак кући (не смете возити аутомобил 24ч након седације).',
          en: 'Arrange someone to escort you home (no driving for 24h after sedation).',
          ru: 'Организуйте сопровождение домой (нельзя водить авто 24 часа после седации).',
        },
      },
      {
        id: 'his-4',
        text: {
          'se-lat': 'Skinite lak sa bar jednog nokta, nakit i kontaktna sočiva; ponesite pamučnu majicu i čarape.',
          se: 'Скините лак са бар једног нокта, накит и контактна сочива; понесите памучну мајицу и чарапе.',
          en: 'Remove nail polish on at least one nail, jewelry, and contact lenses; bring cotton socks.',
          ru: 'Снимите лак хотя бы с одного ногтя, украшения и линзы; возьмите хлопковые носки.',
        },
      },
      {
        id: 'his-5',
        text: {
          'se-lat': 'Dođite 15 minuta pre zakazanog termina radi mirnog razgovora sa anesteziologom.',
          se: 'Дођите 15 минута пре заказаног термина ради мирног разговора са анестезиологом.',
          en: 'Arrive 15 minutes early for a calm pre-procedure check with the anesthesiologist.',
          ru: 'Приходите за 15 минут до приема для беседы с анестезиологом.',
        },
      },
    ],
  },
];
