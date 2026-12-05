import type { OpeningGuide } from './guides'

/**
 * Four interactive middlegame tactical mini-lessons sharing the same step-by-step
 * guided + practice + "What if?" architecture as the opening guides.
 */
export const TACTIC_LESSONS: readonly OpeningGuide[] = [
  {
    id: 'fork-escape',
    color: 'white',
    name: {
      tr: 'Çatal Tuzağından Kaçış',
      en: 'Escaping the Fork Trap',
    },
    tagline: {
      tr: 'Rakip atın çatal karesini hamle yapmadan fark et ve karşı tehditle kurtul.',
      en: 'Spot enemy knight fork squares before moving and escape with counter-threats.',
    },
    idea: {
      tr: 'Atlar iki taşı aynı anda tehdit ettiğinde çoğu oyuncu hemen birini feda eder. Oysa ya çatal karesini önceden kapatabilirsin ya da şah/mat tehdidiyle rakibe zaman bırakmazsın.',
      en: 'When a knight threatens a fork, most players panic and give up the exchange. You can either cover the fork square beforehand or create a bigger counter-threat.',
    },
    offbookRule: {
      tr: 'Şahın ve vezirin aynı renkte veya "at mesafesinde" duruyorsa rakibin atını mutlaka kontrol et.',
      en: 'Whenever your king and queen sit a knight jump apart, always check the enemy knight’s fork squares.',
    },
    pros: [
      {
        tr: 'Bir hamlede kale veya vezir kaybetmeyi önler.',
        en: 'Prevents losing a rook or queen in a single move.',
      },
      {
        tr: 'Saldırı altındayken bile karşı atak (ara hamle) görme alışkanlığı kazandırır.',
        en: 'Builds the habit of finding counter-attacks when under pressure.',
      },
    ],
    cons: [
      {
        tr: 'Rakip piyon veya taş alışı gözüne cazip geldiğinde çatal karesini unutmak kolaydır.',
        en: 'It is easy to overlook a fork square when a tempting pawn capture distracts you.',
      },
    ],
    lines: [
      {
        id: 'guard-fork-square',
        title: {
          tr: '1. Çatal Karesini Önceden Kapat',
          en: '1. Guard the Fork Square Early',
        },
        when: {
          tr: 'Rakip at e5’ten c4 filine saldırıp f3 çatalına bakarken',
          en: 'When an enemy knight on e5 attacks your bishop and eyes f3',
        },
        startFen: 'r2qr1k1/ppp2ppp/8/4n3/2B5/2P3P1/PP1Q1P1P/R4RK1 w - - 0 18',
        moves: [
          {
            san: 'Be2',
            note: {
              tr: 'Hem saldırı altındaki c4 filini kurtar hem de f3 karesini tut! Rakip artık …Af3+ çatalı atamaz.',
              en: 'Save the attacked bishop on c4 AND cover f3! Black can no longer play …Nf3+.',
            },
            wrongMoves: {
              Bb3: {
                tr: 'Dikkat! Filini b3’e çekince f3 karesi boş kalır ve …Af3+ şah-vezir çatalı gelir!',
                en: 'Watch out! Retreating to b3 leaves f3 unguarded and allows the royal fork …Nf3+!',
              },
            },
            whatIfs: [
              {
                id: 'fork-bb3-blunder',
                kind: 'danger',
                prompt: {
                  tr: 'Ya fili dikkatsizce Bb3’e çekersek ne olur?',
                  en: 'What happens if we carelessly play Bb3?',
                },
                moves: [
                  {
                    san: 'Bb3',
                    note: {
                      tr: 'Fil kaçtı ama f3 karesi savunmasız kaldı.',
                      en: 'The bishop retreated, but f3 is completely undefended.',
                    },
                  },
                  {
                    san: 'Nf3+',
                    note: {
                      tr: 'Çatal! Şah ve vezir aynı anda düştü — vezir gidiyor!',
                      en: 'Fork! Both king and queen are attacked — the queen is lost!',
                    },
                  },
                ],
                takeaway: {
                  tr: 'Taşını kaçarken mutlaka eski veya yeni karelerin rakip ata çatal verip vermediğine bak.',
                  en: 'Before retreating a piece, check whether the enemy knight gets a fork square.',
                },
              },
            ],
          },
          {
            san: 'Qe7',
            note: {
              tr: 'Rakip çatal kuramadığı için vezirini oyuna bağlamaya çalışıyor.',
              en: 'Without the fork, Black simply connects the queen.',
            },
          },
          {
            san: 'Rfe1',
            note: {
              tr: 'Şahın güvende, filin sağlam ve kalen açık e-hattına geldi!',
              en: 'Your king is safe, the bishop is solid, and your rook claims the e-file!',
            },
          },
        ],
      },
      {
        id: 'counter-threat-escape',
        title: {
          tr: '2. Çatal Altında Karşı Tehdit (Ara Hamle)',
          en: '2. Escape a Fork with a Counter-Threat',
        },
        when: {
          tr: 'Rakip at c2’ye inip vezir ve kaleyi aynı anda istediğinde',
          en: 'When an enemy knight lands on c2 forking queen and rook',
        },
        startFen: 'r4rk1/pppq1ppp/8/8/3Q4/1P6/PBn2PPP/R4RK1 w - - 0 19',
        moves: [
          {
            san: 'Qc3',
            note: {
              tr: 'Veziri c3’e çek! Hem c2 atına saldırıyorsun hem de b2 filiyle g7’de MAT tehdit ediyorsun!',
              en: 'Play Qc3! You attack the c2 knight AND team up with Bb2 to threaten checkmate on g7!',
            },
            wrongMoves: {
              Qxa7: {
                tr: 'Piyonu almak vakit kaybı: rakip …Axa1 ile kaleyi alır, sonra rahatça kurtulur.',
                en: 'Grabbing the pawn wastes time: Black plays …Nxa1 and wins the exchange.',
              },
            },
            whatIfs: [
              {
                id: 'fork-qc3-mate',
                kind: 'punish',
                prompt: {
                  tr: 'Ya rakip Qc3’ten sonra yine de …Axa1 ile kaleyi alırsa?',
                  en: 'What if Black still takes …Nxa1 after Qc3?',
                },
                moves: [
                  {
                    san: 'Qc3',
                    note: {
                      tr: 'Beyaz vezir b2-g7 çaprazına yerleşti.',
                      en: 'White lines up the queen and bishop on g7.',
                    },
                  },
                  {
                    san: 'Nxa1',
                    note: {
                      tr: 'Rakip açgözlülükle kaleyi aldı ama g7’yi unuttu!',
                      en: 'Black greedily grabs the rook and forgets g7!',
                    },
                  },
                  {
                    san: 'Qxg7#',
                    note: {
                      tr: 'Mat! Fil veziri koruduğu için şah kaçamaz.',
                      en: 'Checkmate! The b2 bishop backs up the queen.',
                    },
                  },
                ],
                takeaway: {
                  tr: 'Çatal yediğinde sadece kaçma — rakibin şahına veya mat karesine karşı tehdit kurabiliyor musun bak!',
                  en: 'When forked, don’t just flee — check if you can create a mating counter-threat!',
                },
              },
            ],
          },
          {
            san: 'f6',
            note: {
              tr: 'Rakip matı engellemek için f6 sürmek zorunda kaldı.',
              en: 'Black is forced to play f6 to stop the checkmate.',
            },
          },
          {
            san: 'Qxc2',
            note: {
              tr: 'Şimdi boştaki atı bedavaya al ve bir taş öne geç!',
              en: 'Now capture the trapped knight for free and emerge a full piece ahead!',
            },
          },
        ],
      },
    ],
  },
  {
    id: 'back-rank-mate',
    color: 'white',
    name: {
      tr: 'Arka Koridor Matı',
      en: 'Back Rank Mate',
    },
    tagline: {
      tr: 'Kendi piyonlarının arkasında sıkışan şahı yakala — ve kendi şahına nefes deliği aç.',
      en: 'Trap a king boxed in by its own pawns — and give your own king breathing room.',
    },
    idea: {
      tr: 'Rok sonrası f-g-h piyonları hiç oynamamışsa şah 1. veya 8. yatayda hapsolur. İki büyük taşla koruyan taşı saptırıp mat edebilirsin; savunmada ise bir piyon sürüp (h3) şaha kaçış karesi açmalısın.',
      en: 'When castled pawns stay on f-g-h, the king is trapped on the back rank. Deflect the defender to deliver mate — and in defense, push a pawn (luft) to escape.',
    },
    offbookRule: {
      tr: 'Açık hatlar açıldığında şahının kaçacak bir karesi (luft) yoksa ağır taşları değişirken çok dikkatli ol.',
      en: 'Once files open, be very careful trading heavy pieces if your king has no escape square (luft).',
    },
    pros: [
      {
        tr: 'Tek bir saptırma fedasıyla kaybedilen veya eşit oyunları anında kazandırır.',
        en: 'Turns equal or worse positions into instant wins with a deflection sacrifice.',
      },
      {
        tr: 'Kendi başına gelebilecek ani arka koridor matlarını önceden önler.',
        en: 'Prevents sudden back-rank checkmates against your own king.',
      },
    ],
    cons: [
      {
        tr: 'Piyon alırken arka sıradaki kaleyi veya veziri unutmak en sık görülen blunder türüdür.',
        en: 'Forgetting your back rank while grabbing a pawn is one of the most common blunders.',
      },
    ],
    lines: [
      {
        id: 'deflection-mate',
        title: {
          tr: '1. Vezir Fedalı Saptırma Matı',
          en: '1. Queen Decoy Back-Rank Mate',
        },
        when: {
          tr: 'Rakip şah g8’de sıkışmış ve sadece f8 kalesi 8. yatayı tutarken',
          en: 'When Black’s king is boxed in on g8 and only Rf8 guards the back rank',
        },
        startFen: '5rk1/ppq2ppp/8/8/4Q3/8/PP3PPP/4R1K1 w - - 0 22',
        moves: [
          {
            san: 'Qe8',
            note: {
              tr: 'Veziri feda et! e1 kalen veziri destekliyor; rakip f8 kalesini saptırmak zorunda.',
              en: 'Sacrifice the queen on e8! Your rook on e1 backs it up, forcing Rf8 to leave the defense.',
            },
            wrongMoves: {
              h3: {
                tr: 'h3 güvenli ama kazanan matı kaçırıyor! Önce şahın 8. yatayına bak.',
                en: 'h3 is safe, but it misses a forced checkmate! Look at Black’s 8th rank first.',
              },
            },
            whatIfs: [
              {
                id: 'backrank-h3-miss',
                kind: 'deviation',
                prompt: {
                  tr: 'Ya acele etmeyip önce h3 ile hava deliği açarsak?',
                  en: 'What if we play a quiet move like h3 first?',
                },
                moves: [
                  {
                    san: 'h3',
                    note: {
                      tr: 'Beyaz yavaş davrandı.',
                      en: 'White plays slowly.',
                    },
                  },
                  {
                    san: 'Re8',
                    note: {
                      tr: 'Rakip hat boyunca kaleyi getirip tüm mat fikirlerini kapattı!',
                      en: 'Black brings the rook to e8 and shuts down the back-rank mate completely!',
                    },
                  },
                ],
                takeaway: {
                  tr: 'Arka koridor zayıfsa rakibe nefes aldıracak tempo verme; zorlayıcı hamleyi hemen oyna.',
                  en: 'When the back rank is weak, strike immediately before the opponent consolidates.',
                },
              },
            ],
          },
          {
            san: 'Rxe8',
            note: {
              tr: 'Rakip kalesi mecburen veziri aldı ama artık 8. yatayı koruyan taş kalmadı.',
              en: 'Black’s rook must capture the queen, abandoning the back rank.',
            },
          },
          {
            san: 'Rxe8#',
            note: {
              tr: 'Arka koridor matı! Piyonlar kendi şahının kaçışını kapattı.',
              en: 'Back-rank checkmate! Black’s own pawns block every escape square.',
            },
          },
        ],
      },
      {
        id: 'create-luft',
        title: {
          tr: '2. Mat Tehdidini Gör ve Hava Deliği Aç',
          en: '2. Spot the Mate Threat & Make Luft',
        },
        when: {
          tr: 'Rakip vezir+kale ile e1 karesinden mat isterken',
          en: 'When Black’s queen and rook battery threatens …Qe1#',
        },
        startFen: '4r1k1/1p2qppp/p7/8/8/1Q6/PP3PPP/2R3K1 w - - 0 24',
        moves: [
          {
            san: 'h3',
            note: {
              tr: 'Önce şahına h2 kaçış karesini aç! Şimdi rakibin …Ve1+ arka koridor numarası artık mat değil.',
              en: 'Open the h2 escape square for your king first! Black’s …Qe1+ trick no longer mates.',
            },
            wrongMoves: {
              Qxb7: {
                tr: 'Tuzak! b7 piyonunu alırsan rakip …Ve1+ ile arka koridor matı yapar!',
                en: 'Trap! Taking b7 walks straight into …Qe1+ back-rank checkmate!',
              },
            },
            whatIfs: [
              {
                id: 'backrank-greed-mate',
                kind: 'danger',
                prompt: {
                  tr: 'Ya boştaki b7 piyonunu alıp Qxb7 oynarsak?',
                  en: 'What happens if we greedily grab the pawn with Qxb7?',
                },
                moves: [
                  {
                    san: 'Qxb7',
                    note: {
                      tr: 'Piyonu aldın ama e1 karesi savunmasız kaldı!',
                      en: 'You won a pawn, but left e1 fatally exposed!',
                    },
                  },
                  {
                    san: 'Qe1+',
                    note: {
                      tr: 'Rakip veziri feda ediyor; kaleyle almak zorundasın.',
                      en: 'Black sacrifices the queen — White is forced to recapture.',
                    },
                  },
                  {
                    san: 'Rxe1',
                    note: {
                      tr: 'Tek yasal hamle.',
                      en: 'The only legal move.',
                    },
                  },
                  {
                    san: 'Rxe1#',
                    note: {
                      tr: 'Arka koridor matı! Piyonu almak oyunu kaybettirdi.',
                      en: 'Back-rank checkmate! Pawn-grabbing lost the game on the spot.',
                    },
                  },
                ],
                takeaway: {
                  tr: 'Piyon avına çıkmadan önce rakibin e-hattında veya d-hattında arka koridor matı olup olmadığını kontrol et.',
                  en: 'Before grabbing a loose pawn, always verify your king isn’t vulnerable on the back rank.',
                },
              },
            ],
          },
          {
            san: 'Qe1+',
            note: {
              tr: 'Rakip yine de arka koridoru denese bile…',
              en: 'Even if Black tries the sacrifice anyway…',
            },
          },
          {
            san: 'Rxe1',
            note: {
              tr: 'Kaleyle al.',
              en: 'Recapture with the rook.',
            },
          },
          {
            san: 'Rxe1+',
            note: {
              tr: 'Rakip şah çekti ama artık mat yok!',
              en: 'It’s only a check now, not checkmate!',
            },
          },
          {
            san: 'Kh2',
            note: {
              tr: 'Şah h2’ye güvenle çıkar ve bir vezir öndesin!',
              en: 'The king steps safely to h2 and you are a full queen ahead!',
            },
          },
        ],
      },
    ],
  },
  {
    id: 'attacking-pinned',
    color: 'white',
    name: {
      tr: 'Açmazdaki Taşa Saldırı',
      en: 'Attacking the Pinned Piece',
    },
    tagline: {
      tr: 'Açmazdaki taşı hemen kırma — piyon veya taşla yüklenip kıpırdayamayan taşı kazan.',
      en: 'Don’t trade off a pinned piece immediately — pile up on it while it cannot move.',
    },
    idea: {
      tr: 'Açmazdaki taş şahı veya veziri koruduğu için yerinden kıpırdayamaz. Bu taşı hemen fille almak yerine piyon sürüp (d5) veya başka bir taşla saldırıp baskıyı artır ("PP on the PP").',
      en: 'A pinned piece is frozen because moving it exposes the king or queen. Instead of trading immediately, attack it again with a pawn or another piece ("Put Pressure on the Pinned Piece").',
    },
    offbookRule: {
      tr: 'Bir taşı açmaza aldığında "Bunu bir piyonla veya ikinci bir taşla daha isteyebilir miyim?" diye sor.',
      en: 'Whenever you pin an enemy piece, ask: "Can I attack it again with a pawn or a second piece?"',
    },
    pros: [
      {
        tr: 'Eşit değişim yerine net bir taş veya piyon kazancı üretir.',
        en: 'Wins whole pieces or pawns instead of settling for equal trades.',
      },
      {
        tr: 'Açmazdaki taşın arkasındaki savunmacının yükünü ikiye katlar.',
        en: 'Overloads the defenders trying to protect the frozen piece.',
      },
    ],
    cons: [
      {
        tr: 'Aceleyle fille atı almak (Bxc6) rakibin pozisyonunu rahatlatır ve şansı kaçırır.',
        en: 'Trading the pinning bishop too early (Bxc6) releases all the tension for free.',
      },
    ],
    lines: [
      {
        id: 'pp-on-the-pp',
        title: {
          tr: '1. Açmazdaki Ata Piyonla Yüklen (d5)',
          en: '1. Pile On the Pinned Knight (d5)',
        },
        when: {
          tr: 'Bb5 fili c6 atını şaha açmaza almışken',
          en: 'When Bb5 pins the c6 knight to the Black king',
        },
        startFen: 'r2qk2r/ppp2ppp/2np4/1Bb1p3/3PP3/2N2N2/PPP2PPP/R2QK2R w KQkq - 0 7',
        moves: [
          {
            san: 'd5',
            note: {
              tr: 'Harika! c6 atı şaha açmazda olduğu için kaçamaz. Piyonla saldırarak koca bir at kazanıyorsun!',
              en: 'Awesome! Because Nc6 is pinned to the king, it cannot move. Pushing d5 wins a whole piece!',
            },
            wrongMoves: {
              Bxc6: {
                tr: 'Fili hemen değişirsen rakip …bxc6 ile rahatlar ve bedava taş şansını kaçırırsın.',
                en: 'Trading Bxc6+ right away lets Black recapture …bxc6 and wastes your pin.',
              },
            },
            whatIfs: [
              {
                id: 'pin-early-trade',
                kind: 'exchange',
                prompt: {
                  tr: 'Ya açmazı beklemeyip hemen Bxc6+ alırsak?',
                  en: 'What if we trade immediately with Bxc6+?',
                },
                moves: [
                  {
                    san: 'Bxc6+',
                    note: {
                      tr: 'Fil atı hemen aldı.',
                      en: 'The bishop captures the knight right away.',
                    },
                  },
                  {
                    san: 'bxc6',
                    note: {
                      tr: 'Rakip piyonla geri aldı — eşit değişim oldu, oysa d5 bir taş kazandırıyordu!',
                      en: 'Black recaptures cleanly — just an equal trade when d5 would have won a full piece!',
                    },
                  },
                ],
                takeaway: {
                  tr: 'Açmazdaki taş bir yere kaçamaz! Onu hemen almak yerine piyonla veya taşla bir kez daha saldır.',
                  en: 'A pinned piece cannot run away! Attack it again instead of trading it off.',
                },
              },
            ],
          },
          {
            san: 'a6',
            note: {
              tr: 'Rakip fili kovarak karşı tehdit yaratmaya çalışıyor.',
              en: 'Black tries to kick your bishop to create counterplay.',
            },
          },
          {
            san: 'Ba4',
            note: {
              tr: 'Açmazı bozmadan çaprazda kal! a4-e8 çizgisi hâlâ aktif.',
              en: 'Step back to a4 and keep the pin alive along the a4-e8 diagonal!',
            },
          },
          {
            san: 'b5',
            note: {
              tr: 'Rakip fili bir daha sürüyor ama c6 hâlâ tutulamıyor.',
              en: 'Black pushes again, yet c6 still cannot escape.',
            },
          },
          {
            san: 'dxc6',
            note: {
              tr: 'Bedava atı piyonla al ve c6’da güçlü bir piyonla bir taş öne geç!',
              en: 'Take the pinned knight with the pawn and go a full piece ahead!',
            },
          },
        ],
      },
      {
        id: 'exploit-pinned-defender',
        title: {
          tr: '2. Açmazdaki Savunmacıyı Yok Say',
          en: '2. Ignore the Pinned Defender',
        },
        when: {
          tr: 'Bg5 fili f6 atını rakip vezire açmaza almışken',
          en: 'When Bg5 pins Nf6 to Black’s queen on d8',
        },
        startFen: 'r2q1rk1/ppp2ppp/5n2/n1bp2B1/8/2N2Q2/PPP2PPP/3RR1K1 w - - 0 12',
        moves: [
          {
            san: 'Nxd5',
            note: {
              tr: 'd5 piyonunu al! f6 atı vezire açmazda olduğu için …Axd5 yapamaz; üstelik şimdi f6’ya ikinci kez saldırıyorsun!',
              en: 'Take the d5 pawn with Nxd5! Nf6 cannot recapture because of Bxd8, and now you attack f6 twice!',
            },
            wrongMoves: {
              Bxf6: {
                tr: 'Önce Bxf6 yaparsan rakip …Vxf6 ile vezirle alır ve açmazdan kurtulur.',
                en: 'If you take Bxf6 first, Black plays …Qxf6 and escapes the pin comfortably.',
              },
            },
          },
          {
            san: 'Be7',
            note: {
              tr: 'Rakip açmazdan kurtulmak için fili araya koydu ama e7’deki fil ve vezir tehlikeye girdi.',
              en: 'Black blocks the pin with Be7, walking into a deadly e-file tactic.',
            },
          },
          {
            san: 'Nxe7+',
            note: {
              tr: 'Şah çekerek e7 filini al!',
              en: 'Capture the bishop on e7 with check!',
            },
          },
          {
            san: 'Qxe7',
            note: {
              tr: 'Vezir geri aldı ama e1 kalen e-hattında hazır bekliyor.',
              en: 'The queen recaptures, stepping straight onto your e1 rook’s file.',
            },
          },
          {
            san: 'Rxe7',
            note: {
              tr: 'Vezir düştü! Açmazdaki taşı sıkıştırmak tüm savunmayı çökertti.',
              en: 'The queen falls! Pressuring the pinned piece collapsed Black’s whole defense.',
            },
          },
        ],
      },
    ],
  },
  {
    id: 'checks-captures-threats',
    color: 'white',
    name: {
      tr: 'Şah-Alış-Tehdit Kontrol Listesi',
      en: 'Checks-Captures-Threats Checklist',
    },
    tagline: {
      tr: 'Her hamleden önce 3 soruyu sırayla sor: 1. Şahlar, 2. Alışlar, 3. Tehditler.',
      en: 'Before every move, scan in strict order: 1. Checks, 2. Captures, 3. Threats.',
    },
    idea: {
      tr: 'Zorlayıcı hamleler rakibin elini kolunu bağlar. İlk bakışta sakin görünen bir pozisyonda bile sırayla şahları, sonra alışları, sonra çifte tehditleri tararsan taktikleri hiç kaçırmazsın.',
      en: 'Forcing moves limit your opponent’s choices. By scanning Checks, then Captures, then Threats on every turn, you spot instant tactics even in quiet-looking positions.',
    },
    offbookRule: {
      tr: 'Aklına ilk gelen sakin hamleyi oynamadan önce mutlaka "Rakip şaha gidebilen bir hamlem var mı?" diye kontrol et.',
      en: 'Before playing your first quiet instinct, always check if you have a forcing check.',
    },
    pros: [
      {
        tr: 'Boştaki taşları ve şahla kurulan çatalları anında yakalar.',
        en: 'Catches loose pieces and check-forks immediately.',
      },
      {
        tr: 'Sürekli bir düşünme rutini oluşturarak rastgele hamleleri azaltır.',
        en: 'Builds a reliable thinking habit that cuts down random moves.',
      },
    ],
    cons: [
      {
        tr: 'Sadece şah çekmek için anlamsız şahlar atma; şahın ardından ne kazandığına bak.',
        en: 'Don’t give pointless checks just because they are checks — look for a follow-up gain.',
      },
    ],
    lines: [
      {
        id: 'check-first',
        title: {
          tr: '1. Önce Şahları Tara (Çifte Saldırı)',
          en: '1. Scan Checks First (Double Attack)',
        },
        when: {
          tr: 'Rakip şahın çaprazı zayıflamış ve a5 fili korumasızken',
          en: 'When Black’s king diagonal is open and Ba5 sits undefended',
        },
        startFen: 'r4rk1/pp4pp/3p4/b4p2/8/3Q4/PP3PPP/3R1RK1 w - - 0 18',
        moves: [
          {
            san: 'Qd5+',
            note: {
              tr: '1. Kontrol — Şahlar! Qd5+ hem g8 şahına şah çeker hem de a5’teki korumasız file saldırır!',
              en: 'Step 1 — Checks! Qd5+ checks the king on g8 AND attacks the undefended bishop on a5!',
            },
            whatIfs: [
              {
                id: 'cct-weak-check',
                kind: 'deviation',
                prompt: {
                  tr: 'Ya başka bir şah olan Qb3+ oynarsak ne olur?',
                  en: 'What if we play the other check, Qb3+?',
                },
                moves: [
                  {
                    san: 'Qb3+',
                    note: {
                      tr: 'Bu da şah ama a5 filine veya başka bir zayıflığa saldırmıyor.',
                      en: 'It gives check, but attacks nothing else.',
                    },
                  },
                  {
                    san: 'Kh8',
                    note: {
                      tr: 'Şah kenara çekilir ve tüm taşlar güvende kalır.',
                      en: 'The king steps aside and Black keeps all their pieces.',
                    },
                  },
                ],
                takeaway: {
                  tr: 'Her şahı değerlendir: şah çekerken aynı anda korumasız bir taşı da isteyen şah kazandırır!',
                  en: 'Compare all checks: the check that also attacks an undefended piece wins material!',
                },
              },
            ],
          },
          {
            san: 'Rf7',
            note: {
              tr: 'Rakip şahı kapatmak zorunda kaldı.',
              en: 'Black is forced to block the check.',
            },
          },
          {
            san: 'Qxa5',
            note: {
              tr: 'Korumasız fili al ve temiz bir taş öne geç!',
              en: 'Capture the undefended bishop and go a full piece up!',
            },
          },
        ],
      },
      {
        id: 'threats-double-attack',
        title: {
          tr: '2. Alış Yoksa Çifte Tehdit Kur',
          en: '2. No Checks or Captures? Create a Double Threat',
        },
        when: {
          tr: 'Şah ve kazançlı alış yokken b5 fili korumasız ve h7 zayıfken',
          en: 'When no check or capture wins, yet Bb5 is loose and h7 is weak',
        },
        startFen: 'r2q1rk1/pp3ppp/4p3/1b6/8/8/PPB2PPP/R2Q1RK1 w - - 0 16',
        moves: [
          {
            san: 'Qd3',
            note: {
              tr: '3. Kontrol — Tehditler! Qd3 hem c2 filiyle Qxh7# matı ister hem b5 filine saldırır. Rakip ikisini birden tutamaz!',
              en: 'Step 3 — Threats! Qd3 threatens Qxh7# with Bc2 AND attacks the loose b5 bishop. Black cannot stop both!',
            },
            wrongMoves: {
              Re1: {
                tr: 'Re1 sakin bir gelişim ama rakip b5 filini koruyup rahatlar. Önce çifte tehditlere bak!',
                en: 'Re1 is quiet and lets Black defend the loose b5 bishop. Look for double threats first!',
              },
            },
          },
          {
            san: 'g6',
            note: {
              tr: 'Rakip matı durdurmak için g6 sürdü ama b5 fili boşta kaldı.',
              en: 'Black plays g6 to stop checkmate, leaving the b5 bishop unprotected.',
            },
          },
          {
            san: 'Qxb5',
            note: {
              tr: 'Matı kurtarmaya çalışan rakibin boştaki filini al!',
              en: 'Capture the undefended bishop and win a clean piece!',
            },
          },
        ],
      },
    ],
  },
]
