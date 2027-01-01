# MyFinance 4.0 · Finanzplanung 2027

MyFinance ist eine deutschsprachige Finanzplanung für den Browser. Die App verbindet Haushaltsbuch, Vermögen, Kredite, Autokauf, Sparziele, Finanzkalender, Prognosen, Szenarien und Nebengewerbe. Sie arbeitet mit Euro und speichert die Daten in IndexedDB auf dem jeweiligen Gerät.

## Lokal starten

Voraussetzung ist Node.js 24 mit npm. Im Projektordner ausführen

```sh
npm ci
npm run dev
```

Die Adresse aus dem Terminal öffnen. Für die installierbare App und die Offline-Funktion den Produktionsbuild verwenden.

```sh
npm run build
npm run preview
```

Die App startet leer. Unter **Übersicht → Beispieldaten ansehen** kannst du mit fiktiven Daten experimentieren. Die Beispiele bleiben im Arbeitsspeicher. Beim Verlassen oder Neuladen wird wieder der eigene Datenbestand angezeigt.

## Die ersten Schritte

1. Unter **Vermögen** dein Guthaben zum Stichtag vor den Buchungen dieses Tages erfassen. Jedes Konto hat einen eigenen Stichtag, eine Farbe und einen optionalen Zinssatz.
2. Unter **Haushaltsbuch** Einnahmen und Ausgaben erfassen. Für gemeinsame Kosten den Gesamtbetrag und den eigenen Anteil eingeben. Ein optionales Enddatum begrenzt die Serie einschließlich dieses Tages.
3. Unter **Kredite** die erste Rate und bei Bedarf den Kreditbeginn hinterlegen. Ein bestehender Kredit kann mit der aktuellen Restschuld und der verbleibenden Laufzeit beginnen.
4. Unter **Spartöpfe** das bereits im Guthaben enthaltene Geld aufteilen. Die monatliche Einzahlung pro Topf einmal erfassen. Zukünftige Änderungen können ab einem frei gewählten Monat gelten.
5. Unter **Finanzkalender** Monat oder Jahr auswählen. Bei einer wiederkehrenden Buchung öffnet ein Klick den einzelnen Termin. Für die ganze Serie das Häkchen bei „Nur diesen Termin bearbeiten“ entfernen. Ein geänderter Einzeltermin ersetzt den ursprünglichen Termin durch eine eigene Buchung.
6. Unter **Szenarien** einen Plan kopieren. Für eine Gehaltsänderung bei einer wiederkehrenden Buchung unter „Betrag ändern“ den neuen Betrag und den ersten Monat angeben. Für einen Aktienverkauf ein Verkaufsdatum und den Erlös im Vermögenswert eintragen. Im Vergleich kannst du die Kennzahl wechseln und Abweichungen zur ersten ausgewählten Variante anzeigen.
7. Unter **Einstellungen** die Mindestreserve, Kategorien, den Diagrammstil und die Anzeige einstellen. Das Augensymbol blendet Beträge in Übersichten aus. Die Anzeige blendet auch Diagrammwerte und Betragsfelder aus. Datensicherungen und CSV-Dateien enthalten die tatsächlichen Werte.

## Planung ab 2027

Der Standardbeginn ist der **1. Januar 2027**. Unter Einstellungen kann der Planungsbeginn geändert werden. Monats- und Jahreswahl, Berichte und Diagramme beginnen frühestens in diesem Zeitraum. Frühere Einträge bleiben in der Datenbank und in Sicherungen. Sie können weiterhin den Anfangsbestand beeinflussen.

Der Kopf zeigt den tatsächlichen Tag und den Planungsbeginn. Übersicht und Vermögen teilen sich die Auswahl **Planungsstichtag**. Ohne manuelle Auswahl gilt der spätere Tag aus Planungsbeginn und heute. „Heute · Ist“ zeigt ausschließlich fällige, verbuchte Bewegungen sowie bereits eröffnete Konten. Ein zukünftiger Stichtag zeigt die Schätzung bis zum gewählten Tag einschließlich der hinterlegten Anfangsbestände. Die Monatswerte reichen bis zum Monatsende. Ein zukünftiger Anfangsbestand zählt erst ab seinem Datum.

Die Diagramme beginnen standardmäßig im Planungsmonat und reichen über zwölf Monate. Zusätzlich stehen 3 und 6 Monate, 2, 5, 10 und 20 Jahre, ein Kalenderjahr, freie Zeiträume und der Rentenbeginn zur Auswahl. Die Finanzprognose kann nur bestätigte, zusätzlich erwartete oder alle Ereignisse einbeziehen. Schätzungen beruhen auf den eingetragenen Zinssätzen und Wertentwicklungen.

## Konten, Sparraten und Rücklagen

Ein Tipp auf einen Kontostand öffnet die Monatsrechnung. Der Anfangsbestand und die einzelnen Zu- und Abgänge ergeben den Monatsendbestand. Eine Buchung lässt sich direkt aus der Liste bearbeiten. Bei Serien kannst du den einzelnen Termin ändern oder die gesamte Serie bearbeiten. Ein bestätigter Kontostandsabgleich setzt den Bankstand am Ende des Tages. Offene Termine bis zum Abgleich werden zur Prüfung markiert.

Ein einzelnes Gehalt mit gleichem Namen und Konto ersetzt den passenden Serientermin im selben Monat. Unter **Gehaltsserie ersetzen** kannst du eine abweichend benannte Serie wählen. Für eine unabhängige Zahlung wähle **Zusätzliches Gehalt neben der Monatsserie**. Bei mehrdeutigen Gehaltszahlungen und fehlenden Kontozuordnungen zeigt die App einen Hinweis.

Unter **Vermögen → Ohne Zuordnung** kannst du einzelne Einträge oder mehrere gleichzeitig einem bestehenden Konto zuordnen. Bei wiederkehrenden Buchungen gilt die Auswahl für die gesamte Serie. Ohne Konto bleiben Einnahmen und Ausgaben im Haushaltsbuch und im Monatsbudget. Sie verändern weder vorhandene Kontostände noch das Vermögen. Das **Standard-Girokonto** unter Einstellungen wird bei neuen Einnahmen, Ausgaben und Sparraten vorausgewählt.

Der Anfangsbestand umfasst alle früheren Termine. Ein Kontostandsabgleich setzt den Bankstand am Ende des gewählten Tages fest. Nachträglich zugeordnete Buchungen bis zu diesem Tag ändern diesen Stand nicht. Sparraten benötigen ein Quell- und ein Zielkonto. Bei einem Spartopf auf demselben Konto wird der Betrag dort reserviert. Freies Monatsbudget bleibt ein Planwert.

Die Bankauswahl verwendet lokale Farben und neutrale Symbole. Ein Anbieter kann beliebig viele Konten haben. Bei Brokern können Verrechnungskonto, verzinstes Guthaben und Depot separat erfasst werden. Ein Wertpapierkauf verschiebt den Kaufbetrag ins Depot. Nur die Gebühren mindern das Nettovermögen. Zinsen und Renditen werden aus den eingegebenen Jahreswerten abgeleitet.

Einzelne Sparraten haben eigene Fälligkeiten, Zielkonten, Enddaten und Änderungen. Eine Rate von null pausiert die Zahlung. Für Sonderzahlungen lassen sich mehrere prozentuale Anteile hinterlegen. Der unverteilte Anteil bleibt beim Eingangskonto. Die Übersicht zeigt die Aufteilung nach Konten und Banken. Interne Umbuchungen ohne Sparzuweisung verändern das Monatsbudget nicht.

Für eine jährliche Rücklage einen Spartopf mit automatischer Rate, Beginn, Fälligkeit, Zielbetrag und Konto anlegen. „Jährlich wiederholen“ ermöglicht weitere Zyklen. Bei einer Rechnung den zugehörigen Spartopf auswählen. Der Betrag wird als Ausgabe erfasst und mindert Guthaben und Topf. Der gedeckte Anteil wird im verfügbaren Budget gutgeschrieben. Ein ungedeckter Rest belastet den Monat. Übersteigt die Summe der Töpfe den Kontostand, erscheint ein Hinweis.

## Finanzierung und Planung

Bei einer **einmaligen Ausgabe** wählst du unter **Finanzierungsquelle** das Monatsbudget, ein Sparkonto, einen Spartopf, einen Kredit oder eine Kombination. Die Teilbeträge beziehen sich auf deinen eigenen Anteil. Ein Restbetrag belastet das Monatsbudget. Unter **Einmalige Anschaffungen aus Vermögen** siehst du die Entnahmen aus Sparkonten und Rücklagen. Der tatsächliche Zahlungsstrom enthält den gesamten verbuchten Kaufbetrag.

Für den Kreditanteil werden Laufzeit, Sollzins und Ratenkonto erfasst. Der Kredit finanziert den Kauf direkt. Die erste Rate ist im Folgemonat fällig. Im Finanzkalender kannst du fällige Raten verbuchen. Für eine kombinierte Anschaffung lassen sich mehrere Konten und Spartöpfe sowie ein Kredit auswählen.

Kredite können eine jährliche Sondertilgungsgrenze und eine Ablösegebühr enthalten. Die Grenze gilt pro Kalenderjahr für Teiltilgungen. Eine vollständige Ablösung kann separat geplant werden. Die freigewordene Rate kann ab dem Folgemonat prozentual auf Sparkonten verteilt werden. Der Tilgungsplan zeigt die Zinsersparnis gegenüber dem Verlauf ohne Sondertilgungen.

Für Fahrzeuge können zusätzliche Kosten mit Fälligkeit, bestehende Restschulden und Sondertilgungen erfasst werden. Die wirtschaftlichen Gesamtkosten berücksichtigen Wertverlust, Zinsen, Gebühren und Unterhalt. Der Zahlungsabfluss erfasst stattdessen Eigenkapital und Kreditraten sowie laufende und einmalige Kosten. Die Schätzung zeigt 1, 2, 3, 5 und 10 Jahre.

Bei Anschaffungen lässt sich das Eigenkapital auf mehrere Konten verteilen und eine Schlussrate hinterlegen. Der frühestmögliche Kaufmonat ist eine Schätzung über zehn Jahre anhand der selbst gewählten Bedingungen. Bei Meilensteinen kann ein Konto oder Spartopf als Ziel dienen. Szenarien zeigen Einzelkonten und Spartöpfe. Ein Geschäftskonto kann im Nebengewerbe als Voreinstellung ausgewählt werden. Die Berichte bieten Bankaufteilung und eine Zwölfmonatsprognose.

## Funktionen aus Version 3.0

- **Übersicht** bündelt Konten, Rücklagen, Ziele, Sonderzahlungen und interaktive Diagramme. Unter „Dashboard anpassen“ lassen sich Bereiche ausblenden und verschieben. Die Einstellung wird lokal gespeichert. Durchgezogene Linien zeigen historische Werte, gestrichelte Linien Schätzungen. Fehlende Kontostände vor dem ersten Stichtag bleiben leer. Das Diagramm reagiert auf Berührung, Maus und Pfeiltasten.
- **Haushaltsbuch** startet im aktuellen Monat. Die Pfeile wechseln direkt den Monat. Der Monatsname öffnet die Auswahl. „Dieser Monat“ springt zurück. Das Plus-Menü bietet Einnahme, Ausgabe, Sparrate und Umbuchung. Bei einer Serie lässt sich ein einzelner Termin verbuchen oder verschieben. Eine Ausnahme ersetzt die ursprüngliche Fälligkeit.
- **Variable Ausgaben** bietet unter **Budget planen** einen Vorschlag von 650 € pro Monat. Wähle Startmonat und Budgetkonto. Bei einer bestehenden Pauschale nutze **Pauschale umwandeln**. Die App behält die Originalbuchung und ersetzt offene Termine ab dem gewählten Monat durch die Budgetregel. Unter **Freizeit & Konsum** lassen sich bestehende Ausgaben einer Kategorie zuordnen. Teilbudgets dienen als Richtwerte.
- Die Prognose ergänzt den offenen Betrag bis zum Monatsbudget. Nur der aus dem laufenden Budget bezahlte Anteil einer Anschaffung zählt mit. Bei aktivem Übertrag bleibt der Rest auf dem Konto und erhöht das Folgemonatsbudget. **Restbudget sparen** legt eine bearbeitbare Sparzahlung an. Erst verbuchte Zahlungen verändern den tatsächlichen Kontostand.
- **Soll und Ist** zeigt Budget, verbuchte Zahlungen und Abweichungen. Unter „Kategoriebudgets“ lassen sich monatliche Grenzen setzen. Der Monatsabschluss markiert den Monat als abgeschlossen und bleibt korrigierbar. Der folgende Monat übernimmt die Bestände rechnerisch. Überschüsse lassen sich ausdrücklich als Sparzahlung verbuchen.
- **Vermögen** bietet Kontostandsabgleich. Der eingegebene Bankstand erzeugt eine nachvollziehbare Differenzbuchung ohne Budgetwirkung. Konten können dem Zahlungsverkehr, freien Ersparnissen, zweckgebundenen Rücklagen oder gebundenem Vermögen zugeordnet werden.
- **Spartöpfe** können aus Zielbetrag, bisheriger Rücklage und Fälligkeit eine monatliche Rate berechnen. Der laufende Monat und der Fälligkeitsmonat zählen mit. Bei einer Sparbuchung für denselben Topf zählt deren Betrag statt der regulären Rate. Eine Auszahlung oder verknüpfte Ausgabe reduziert den Topf. Eine reine Zweckbindung verändert den Kontostand nicht. Eine Sparrate von null pausiert eine Serie ab dem gewählten Monat.
- **Weitere Funktionen** enthält Verträge, Meilensteine, Anschaffungen und Berichte. Verträge ergänzen bestehende regelmäßige Ausgaben. Bei automatischer Verlängerung wird die Kündigungsfrist um den vereinbarten Zeitraum fortgeschrieben. Meilensteine und Anschaffungen verwenden eine Schätzung über zehn Jahre. Der Anschaffungsplaner prüft Guthaben, Eigenkapital, Notgroschen und den freien Monatsbetrag nach der ersten Kreditrate. Varianten lassen sich als getrennte Szenarien speichern und ausdrücklich übernehmen.
- **Jahresplanung** vergleicht zwei Jahre. Auf Smartphones enthält jeder Monat aufklappbare Details. Die Vermögensveränderung vergleicht die Endstände von Januar und Dezember. **Berichte** bietet eine lokale Druckansicht mit wählbaren Abschnitten. Im Druckdialog „Als PDF speichern“ wählen.
- **Altersvorsorge** vergleicht den inflationsbereinigten Monatsbedarf mit den geplanten laufenden Nettoeinnahmen bei Rentenbeginn. Die Differenz ergibt die geschätzte Versorgungslücke.
- **Einstellungen** bietet eine Erinnerung an die Datensicherung beim Öffnen der App. Der letzte Export bestimmt den nächsten Hinweis.

## Berechnungen

### Haushaltsbuch und Vermögen

- Das Monatsbudget teilt wiederkehrende Beträge durch die Anzahl der Monate im Intervall. Verträge unterstützen auch individuelle Abstände von 1 bis 120 Monaten. Einmalige Beträge zählen im Fälligkeitsmonat. Der Zahlungssaldo verwendet die tatsächlichen Fälligkeiten. Ein Termin am 31. fällt in kürzeren Monaten auf den letzten Tag.
- Frei verfügbar ist das Einkommen abzüglich Fixkosten, variabler Ausgaben und Sparrate. Die Sparrate umfasst Spartöpfe, zusätzliche Rücklagen und die Steuerrücklage des Nebengewerbes. Interne Umbuchungen ändern weder Einkommen noch Vermögen.
- Der Status beschreibt, wie sicher eine Zahlung ist. Das Guthaben ändert sich erst bei „Als erfolgt verbuchen“ für einen bestätigten, fälligen Termin. Wiederkehrende Zahlungen im Kalender einzeln verbuchen. Für Kredite „Bis hier verbuchen“ wählen. Bezahlte Geschäftsvorgänge fließen automatisch ein. Die Prognose enthält auch erwartete, geschätzte und hypothetische Buchungen.
- Gesamtvermögen umfasst Guthaben, Anlagen, Fahrzeuge und aktuelle Vertragswerte der Altersvorsorge. Nettovermögen zieht die Restschulden ab. Das verfügbare Guthaben berücksichtigt die Abzüge für den Notgroschen, zweckgebundene Rücklagen und gebundenes Vermögen.
- Die Vermögensentwicklung wird aus den gespeicherten Werten und Buchungsterminen berechnet. Für die Vergangenheit gilt der jeweilige Anlagenwert ab Stichtag. Es gibt keine automatische Kursabfrage. Veränderungen der Ausgangsdaten wirken sich auch auf den berechneten Verlauf aus.

### Konten und Jahresplanung

Unter **Vermögen** ein Guthaben mit Kontotyp anlegen. Aktien, Wertpapierdepots, sonstige Anlagen und Fahrzeuge sind eigene Vermögenswerte. Ein Einzeltermin kann auf einen Tag oder auf einen Monat gelegt werden. Bei Monatsangabe gilt der erste Tag. Umbuchungen zwischen zwei Konten erfassen einen Abgang und einen gleich hohen Zugang. Sie verändern weder das Budget noch das Gesamtvermögen. Einem Konto zugewiesene Spartöpfe zählen zum vorhandenen Guthaben.

Einnahmen lassen sich ganz oder anteilig einem weiteren Konto, einem Spartopf oder einer Sondertilgung zuweisen. Bei einem verknüpften Spartopf geht der Anteil auf dessen Konto. Eine Sondertilgung fließt in die Kreditrate des jeweiligen Fälligkeitsmonats ein, sofern der Kredit noch läuft. Die Zahlung ist auf die offene Schuld begrenzt. Der Zinssatz eines Guthabens wird für die Prognose ab dem Folgemonat monatlich auf den Kontostand angewendet.

Die **Jahresplanung** zeigt 12 Monate. Einen Monat in der Tabelle auswählen und darunter Buchungen anlegen oder bearbeiten. Der Jahresvergleich zeigt Budgets, Kontostände und Nettovermögen. Die Vergangenheit verwendet verbuchte Kontobewegungen, ab dem laufenden Monat gelten Schätzungen. Sonderzahlungen sind in den Summen enthalten. Zusätzliches Sparpotenzial ist der positive Teil des frei verfügbaren Monatsbetrags.

### Altersvorsorge

Unter **Altersvorsorge** Geburtsmonat, Rentenalter, Zielalter und optionale Inflation einstellen. Voreinstellungen sind Beispiele. Für jedes Produkt können Vertragswert, eigener Beitrag, Arbeitgeberzuschuss, Änderungen ab einem Monat, Beitragsende, erwartete Rendite, Bruttorente und Kapitalauszahlung getrennt eingegeben werden. Ein individueller Steuersatz mindert die Auszahlungen. Die Annahmen gelten auch in der Finanzprognose. Im Szenario können sie unabhängig verändert werden.

Ab dem aktuellen Monat berechnet die Prognose den Vertragswert mit monatlicher Verzinsung, Eigenbeiträgen und Arbeitgeberzuschüssen. Nur Eigenbeiträge belasten das Konto. Im Rentenmonat enden die Beiträge, die Monatsrente beginnt und eine geplante Kapitalauszahlung fließt einmalig zu. Die Bruttoauszahlung mindert den Vertragswert bis auf null. Die eingegebene Monatsrente ist ein separater Anspruch. Sie wird weder kapitalisiert noch vom Vertragswert abgezogen. Die Kaufkraft entspricht dem prognostizierten Nettovermögen, abgezinst mit der gewählten Inflation. Die historischen Werte vor dem aktuellen Stichtag enthalten keine zurückgerechneten Vorsorgewerte.

### Kredite

MyFinance rechnet mit monatlichen Annuitäten und einem konstanten Jahreszins. Die Anzahlung reduziert den Kreditbetrag. Bei einer Monatsrate von null berechnet die App die Rate aus Laufzeit, Zins und gewünschter Schlussrate. Eine manuelle Monatsrate bestimmt die verbleibende Schlusszahlung. Zinsen und Tilgung werden auf Cent gerundet. Die letzte Zahlung gleicht Differenzen aus.

Der monatliche Sollzins entspricht dem Jahreszins geteilt durch zwölf. Für einen Effektivzins wird die zwölfte Wurzel des Jahresfaktors verwendet. Das ist eine Schätzung, da Gebühren und Zahlungszeitpunkte den Effektivzins beeinflussen. Gebühren fallen mit der ersten Rate an. Die Gesamtrückzahlung enthält alle Zahlungen an den Kreditgeber einschließlich Gebühren.

Sondertilgungen folgen auf die reguläre Rate. Bei „Laufzeit verkürzen“ bleibt die Rate konstant und die Restschuld sinkt früher auf null. Bei „Rate reduzieren“ wird die verbleibende Rate neu berechnet. Eine vollständige Ablösung zahlt die verbleibende Schuld sofort. Vertragsabhängige Vorfälligkeitskosten sind manuell zu berücksichtigen.

Ohne Kreditbeginn gilt die Schuld sofort. Bei einer ausdrücklich gewählten Auszahlung wird der Nettokreditbetrag zum Kreditbeginn als Guthaben gebucht. Fehlt dann das Datum, gilt der Vormonat der ersten Rate. Die Auszahlung zählt nicht als Einkommen.

### Autokauf

Der Vergleich addiert Wertverlust, Zinsen, Gebühren und Unterhalt für ein bis zehn Jahre. Tilgung und Kaufpreis werden nicht zusätzlich berechnet. Der Listenpreis dient der Orientierung. Der Kaufpreis abzüglich Inzahlungnahme und Eigenkapital bestimmt die Finanzierung. Bei „Bisheriges Fahrzeug behalten“ ist der aktuelle Fahrzeugwert die Basis der Abschreibung.

Ein fester Restwert wird im Fahrzeugvergleich linear auf die Haltedauer verteilt. Danach läuft die Abschreibung bis auf null weiter. Alternativ wird ein jährlicher prozentualer Wertverlust auf den jeweiligen Restwert angewandt. Die Restschuld steht separat in der Tabelle.

„Als Szenario planen“ erstellt eine Kopie des aktuellen Plans. Beim Kauf wird das erste vorhandene Fahrzeug ersetzt, das Eigenkapital als Ausgabe erfasst und die Finanzierung ab dem Kaufdatum berücksichtigt. Die erste Rate folgt einen Monat später. Für die Prognose wird der Restwert in eine jährliche Wachstumsrate umgerechnet. Der Unterhalt wird auf Monate verteilt. Bestehende Kredite und frühere Fahrzeugkosten im Szenario bei Bedarf anpassen.

### Prognose und Nebengewerbe

Das Dashboard zeigt Gesamtvermögen, Nettovermögen und Ersparnisse vom Anfangsbestand bis zum letzten Monatsende des gewählten Zeitraums. Mit **Pos1** und **Ende** oder durch Antippen kannst du Start und Ende auswählen. Bei zwölf Monaten sind es 13 Punkte. Unter **Kontostand** kannst du jedes Sparkonto einzeln prüfen.

Die Monatsendstände bilden die Grundlage für den Folgemonat. Eine einzelne Einzahlung in einen Spartopf ersetzt nur die Rate dieses Monats. In den folgenden Monaten gilt wieder die hinterlegte Rate. Einmalige Entnahmen wirken am Zahlungstag. Bei einem geschlossenen Monat geht der verbuchte Bestand in den Folgemonat ein.

Die Ersparnisse enthalten die Guthaben der Sparkonten und die gedeckten Rücklagen auf anderen Konten. Unter **Notgroschen** kannst du mehrere Konten auswählen und die Deckung für 6 bis 60 Monate prüfen. Zweckgebundene Spartöpfe haben Vorrang. Die automatische Reservierung nutzt verfügbares Guthaben bis zum Sparziel. Bisherige Spartöpfe behalten ihren eingetragenen Betrag und ihre Sparraten. Über „Ziel bearbeiten“ kannst du die automatische Reservierung aktivieren. Die Monatstabelle zeigt, wie sich die Deckung durch Einzahlungen und Entnahmen verändert. Die Kontodetails zeigen alle Buchungen.

Unter **Vermögen** kannst du bei einem Wertpapier oder Gegenstand den Bruttoerlös, Steuern, Gebühren, das Zielkonto und den erwarteten Verkaufstermin eintragen. Die Prognose ersetzt den Vermögenswert ab dem Termin durch den geschätzten Nettoerlös. Im Ist-Bestand gilt der Verkauf erst nach „Verkauf erfolgt“ im selben Vermögenswert als gebucht. Der Verkauf erzeugt dabei die Einnahme auf dem Zielkonto.

Die Prognose beginnt im gewählten Planungsmonat und reicht bis zu 1.440 Monate. Alternativ direkt bis zum Rentenbeginn oder zum eingestellten Zielalter planen. Sie ergänzt das heutige Guthaben um die noch fälligen Zahlungen. Die Werte am Monatsende berücksichtigen Verkaufserlöse, auslaufende Verpflichtungen, Kreditaufnahmen und Änderungen der Sparraten. Die Rücklagen beginnen mit dem aktuellen Stand der Spartöpfe und wachsen bei manuellen Topfraten ab dem nächsten Monat. Automatische Rücklagen starten im laufenden Monat. Die Zieltermine gehen von monatlichen Einzahlungen aus. Spartopfstände starten beim eingegebenen Betrag. Verbuchte, dem Topf zugewiesene Einnahmen erhöhen diesen Stand. Monatliche Sparraten sind Planwerte. Bei einem verknüpften Konto wird die zweckgebundene Summe vom frei verfügbaren Guthaben abgezogen.

Die Wertentwicklung von Anlagen wird mit dem eingegebenen Jahresfaktor auf Monatsbasis fortgeschrieben. Alle zukünftigen Werte sind Annahmen. Szenarien besitzen unabhängige Kopien ihrer Ausgangsdaten. Spätere Änderungen am aktuellen Plan werden nicht automatisch übernommen.

Die Gewinnübersicht verwendet bezahlte Vorgänge im gewählten Zeitraum. Die Steuerrücklage ist ein frei einstellbarer Anteil des positiven Gewinns. Der CSV-Export enthält die Vorgänge des gewählten Monats oder Jahres. Das Nebengewerbe dient der Planung und ersetzt keine steuerrechtliche Buchhaltung.

## Migration, Datenschutz und Sicherungen

Version 4 übernimmt Daten und Sicherungen der Versionen 1, 2 und 3 einschließlich Szenarien, Konten und Einstellungen. Version 2 und 3 behalten ihren Buchungsstatus. Für ältere Datensätze wird der Planungsbeginn auf den 1. Januar 2027 gesetzt. Für Version 1 gilt die bisherige Fälligkeitsregel. Bereits fällige bestätigte Buchungen, Verkäufe und Kreditraten werden bis zum Migrationstag als verbucht übernommen. Spätere Fälligkeiten bleiben geplant. Frühere Buchungen ohne Konto bleiben auch bei einem einzigen Konto in „Ohne Zuordnung“. Die Migration wird vor dem Speichern geprüft und in einer IndexedDB-Transaktion durchgeführt. Scheitert die Prüfung, bleibt der ursprüngliche Datensatz erhalten.


Die App verwendet lokale Schriftarten, Symbole und Bilder. Sie benötigt weder Backend noch Bankverbindung oder Tracking. Daten gelten pro Browserprofil und Website-Adresse. Beim Wechsel von localhost zu GitHub Pages die Daten exportieren und am neuen Ort importieren. Für die Arbeit mit einem Datenbestand möglichst nur einen Tab nutzen.

Unter **Einstellungen → Datensicherung** erstellt der Export eine JSON-Datei. Ohne Passwort ist sie lesbar. Mit Passwort wird sie lokal mit AES-GCM und einem über PBKDF2-SHA-256 abgeleiteten Schlüssel verschlüsselt. Das Passwort wird nicht gespeichert und kann nicht wiederhergestellt werden. Beim Import die Datei auswählen und bei verschlüsselten Dateien vorher das Passwort eingeben. Die App prüft die Daten vor der Bestätigung. Der Import ersetzt den aktuellen Datenbestand.

Das Löschen der Website-Daten entfernt auch die lokale Datenbank. Regelmäßig eine Sicherung außerhalb des Browsers aufbewahren. Zurücksetzen erfordert eine Bestätigung.

## PWA und Veröffentlichung

Beim ersten Online-Aufruf lädt der Service Worker die Dateien des Builds in einen versionsabhängigen Cache. Nach abgeschlossener Installation ist die App offline nutzbar. Neue Builds erhalten eine eigene Cache-Version. Ein verfügbares Update kann in der App aktiviert werden. Beim Aktivieren werden alte App-Caches entfernt.

Auf iPhone und iPad die geöffnete Seite in Safari über das Teilen-Menü zum Home-Bildschirm hinzufügen. Auf dem Mac oder Desktop die Installationsfunktion eines unterstützten Browsers nutzen. Für eine veröffentlichte App ist HTTPS erforderlich.

Der Workflow [pages.yml](.github/workflows/pages.yml) ist ausschließlich manuell auslösbar. Nach Freigabe in den Repository-Einstellungen GitHub Actions als Pages-Quelle auswählen und unter Actions den Workflow „MyFinance“ starten. Der Build verwendet relative Pfade und funktioniert unter dem Projektpfad `/My-Finance/`. Nur `dist/` wird veröffentlicht.

## Tests und Projektstruktur

```sh
npm test
npm run build
npm run browser
WEBKIT=1 npm run browser
npm run pwa
```

Die Tests verwenden ausschließlich fiktive Daten. Die PWA-Prüfung prüft Manifest, Installierbarkeit und Offline-Navigation in einem temporären Chrome-Profil. Der Browserlauf testet auch die Datenübernahme beim Cache-Wechsel und die Monatsnavigation mit emulierten iPhone- und iPad-Profilen. Die Browserprüfung startet einen temporären lokalen Server und ein isoliertes Profil. Sie nutzt auf macOS vorhandenes Chrome oder Playwright Chromium. Bei Bedarf die Browser mit `npx playwright-core install chromium webkit` installieren. Die Screenshots landen im ignorierten Ordner `test-results/`.

- `src/model.ts` definiert die Datenstruktur und Validierung.
- `src/finance.ts`, `src/loans.ts` und `src/retirement.ts` enthalten die Berechnungen.
- `src/storage.ts` verwaltet IndexedDB und Sicherungen.
- `src/main.tsx` verbindet die Ansichten. `src/editor.tsx` enthält die Eingabeformulare.
- `worker.js` und `vite.config.ts` erzeugen den Offline-Cache beim Build.
- `tests/` enthält Rechentests und Browserprüfungen.
