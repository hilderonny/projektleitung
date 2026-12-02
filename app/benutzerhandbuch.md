# Benutzerhandbuch Projektleitungs-Cockpit

Dieses Handbuch erklärt Ihnen, wie Sie die Anwendung im Projektalltag nutzen. Es ist für Projektleiterinnen und Projektleiter geschrieben, die nicht jeden Fachbegriff kennen müssen. Wenn Ihnen ein Wort unklar ist, schauen Sie ins [Glossar](/glossar) oder in die [Hilfe](/hilfe).

Die Anwendung ersetzt eine Sammlung von Textdateien (das „Projekthandbuch“) durch eine einzige, lokale Anwendung. Alles bleibt auf Ihrem Rechner. Es gibt keine Anmeldung, keinen Versand von E-Mails und keine Cloud.

## Einstieg in 10 Minuten

**1. Anwendung starten.** Haben Sie die [Desktop-Anwendung](#desktop-anwendung) installiert, starten Sie „Projektleitung“ wie jedes andere Programm. Sonst öffnen Sie ein Terminal im Projektordner, geben `npm start` ein und öffnen dann im Browser `http://127.0.0.1:3000`.

**2. Ihren Namen eintragen.** Unten links in der Seitenleiste steht „Bearbeitername festlegen“. Tragen Sie dort unter „Einstellungen“ Ihren Namen ein (siehe [Einstellungen und Bearbeitername](#einstellungen-und-bearbeitername)).

**3. Projekt anlegen oder übernehmen.** Beim ersten Start fragt Sie die Anwendung, wie Sie beginnen möchten: **Neues Projekt anlegen** (Projektname genügt, Auftraggeber und Projektleitung können Sie gleich mit eintragen) oder **Bestehendes Projekt importieren**, wenn Sie schon eine Projektdatei (`*.plprojekt`) haben, etwa von einem anderen Rechner (siehe [Projekte exportieren und importieren](#projekte-exportieren-und-importieren)).

**4. Die Startseite zeigt Ihnen drei erste Schritte.** Sie führen Sie zu „Projektauftrag“. Tragen Sie dort ein:

- Auftraggeber, Projektleitung, Start- und Endtermin, Budgetrahmen
- das Hauptziel in einem Satz und mindestens ein messbares Erfolgskriterium
- was im Umfang enthalten ist und was ausdrücklich **nicht**
- die Toleranzen (zum Beispiel Termin ± 7 Tage, Budget ± 10 %). Sie bestimmen später die Ampeln.

**5. Menschen erfassen.** Unter „Stakeholder“ legen Sie Auftraggeber, Fachbereich, Lieferanten und Betrieb an. Wichtig sind Einfluss, Interesse und die Haltung (unterstützend, neutral, skeptisch).

**6. Meilensteine anlegen.** Unter „Meilensteine“ tragen Sie die wichtigen Termine ein, zum Beispiel „Anforderungen freigegeben“ und „Go-live“.

**7. Aufgaben und Risiken.** Legen Sie unter „Aufgaben“ an, was als Nächstes ansteht (eine Person, ein Datum, ein Ergebnis). Unter „RAID-Log“ halten Sie Risiken fest, die Ihnen Sorgen machen.

**8. Wochenreview.** Einmal pro Woche öffnen Sie „Wochenreview“ und gehen die Checkliste durch. Das dauert etwa 30 Minuten und hält alles aktuell.

> Tipp: Sie müssen nicht alles sofort ausfüllen. Die Anwendung weist Sie unter „Lücken & Hinweise“ darauf hin, was fehlt, ohne Sie zu blockieren.

Wenn Sie erst einmal alles ausprobieren möchten, legen Sie das Demo-Projekt an (siehe [Demo-Daten](#demo-daten)).

## Aufbau der Navigation

Links steht das Menü in vier Gruppen, oben stehen der Projektumschalter, das Suchfeld und die Schaltfläche „Neu“.

| Gruppe | Inhalt |
|---|---|
| Überblick | Startseite (Dashboard), Zeitleiste, Lücken & Hinweise, Wochenreview, Einarbeitung, Heads-up, Hilfe |
| Planung | Projektauftrag, Stakeholder, Arbeitspakete, RACI-Matrix, Meilensteine |
| Steuerung | Aufgaben, RAID-Log, Entscheidungen, Änderungen, Lieferanten, Schnittstellen |
| Verlauf | Besprechungen, Projekttagebuch, Statusberichte, Abnahmen, Lessons Learned, Kommunikationsplan, Glossar |

**Neu** (Taste <kbd>n</kbd>) öffnet ein Menü, mit dem Sie von überall ein neues Objekt anlegen, zum Beispiel eine Aufgabe, ein Risiko oder einen Tagebucheintrag.

**Suche** (Taste <kbd>/</kbd>) springt in das Suchfeld.

**IDs.** Jedes Objekt bekommt eine feste Nummer: `S-03` für einen Stakeholder, `AP-2.1` für ein Arbeitspaket, `M-04` für einen Meilenstein, `R-007` für ein Risiko, `E-021` für eine Entscheidung, `CR-003` für einen Änderungsantrag. Die Nummern werden nie wiederverwendet. Sie können sie in Protokollen und Mails verwenden; die Suche findet sie.

**Archivieren statt Löschen.** Fast überall gibt es „Archivieren“. Das Objekt verschwindet aus den Listen, bleibt aber erhalten und lässt sich über den Filter „Archiv“ wiederherstellen.

## Ein typischer Wochenablauf

Das Wochenreview ist der Kern Ihrer Pflegeroutine. Sie starten es unter „Wochenreview“ mit **Review starten** und haken die Punkte ab (zum Beispiel: Aufgaben der nächsten 14 Tage prüfen, Zulieferer abfragen, RAID-Log durchsehen, Ampeln prüfen, Datensicherung prüfen). Zu jedem Punkt gibt es einen Link auf die passende Seite und eine aktuelle Zahl.

1. **Montag oder Freitag:** Review starten, Punkt für Punkt durchgehen.
2. **Unter „Lücken & Hinweise“** sehen Sie alles, was fehlt oder veraltet ist, mit Link zur Stelle. Erledigen Sie das Wichtigste.
3. **Review abschließen:** Die Anwendung öffnet danach einen vorbereiteten **Wochenrückblick** im Projekttagebuch. Prüfen Sie den Text, ergänzen Sie ihn und speichern Sie ihn.
4. **Alle zwei bis vier Wochen:** einen Statusbericht erzeugen (siehe unten).

Nicht abgehakte Punkte blockieren den Abschluss nicht. Die Anwendung erinnert Sie aber auf der Startseite, wenn die letzte Review mehr als sieben Tage zurückliegt.

## Die Startseite (Dashboard)

Oben steht die **Projektampel** mit Trend. Darunter sehen Sie fünf Dimensionen (Termine, Budget, Umfang/Qualität, Ressourcen/Team, Zulieferer), Kennzahlen, Fristen, Heads-up-Notizen und Hinweise.

### Ampel und Überschreibung

| Ampel | Bedeutung |
|---|---|
| Im Plan (grün) | Alles läuft nach Plan |
| Gefahr (gelb) | Es gibt ein Problem, eine Gegenmaßnahme läuft |
| Plan verfehlt (rot) | Der Plan wird verfehlt, eine Entscheidung ist nötig |

Die Farbe wird nie allein verwendet; zu jedem Status gehören ein Symbol und ein Text.

Die **Gesamtampel ist die schlechteste der fünf Dimensionen**. Jede Dimension wird aus Ihren Daten berechnet. Einige Beispiele:

- **Termine:** ein überfälliger Meilenstein ist rot, ein Verzug innerhalb der Toleranz ist gelb.
- **Budget:** genehmigte Zusatzkosten aus Änderungsanträgen gegen das Budget und der Aufwand der Arbeitspakete gegen den Plan.
- **Umfang/Qualität:** Abnahmen, Mängel, Schnittstellen und Änderungsanträge.
- **Ressourcen/Team:** überfällige Aufgaben, blockierte Arbeitspakete, Personalrisiken.
- **Zulieferer:** Lieferungen und Abhängigkeiten.

Klicken Sie eine Ampel an, um zu sehen, **warum** sie so steht. Wenn Sie mehr wissen als die Daten, können Sie sie **mit Begründung überschreiben** (Seite der Ampel, „Überschreiben“). Die Überschreibung ist sichtbar markiert („manuell“) und gilt, bis Sie sie über **Aufheben** zurücknehmen. Frühere Überschreibungen bleiben mit Begründung im Verlauf. Prüfen Sie sie bei jeder Review; vergessene Überschreibungen verfälschen das Bild.

Der **Trend** (besser, gleich, schlechter) vergleicht mit dem letzten Statusbericht oder der letzten abgeschlossenen Wochenreview.

## Lücken und Hinweise

Unter „Lücken & Hinweise“ sammelt die Anwendung alles, was fehlt oder zu alt ist: ein Arbeitspaket ohne Verantwortlichen, ein Risiko ohne Maßnahme, eine Entscheidung ohne Frist, ein Protokoll, das noch nicht verschickt wurde, ein Stakeholder, der länger nicht kontaktiert wurde. Sie können nach Bereich filtern. Alles ist ein **Hinweis, keine Sperre**. Sie entscheiden, was Sie erledigen.

**Markierungen in den Formularen:**

| Markierung | Bedeutung |
|---|---|
| rotes Sternchen (Pflichtfeld) | Ohne diese Angabe wird nicht gespeichert. |
| „(empfohlen)“ | Darf leer bleiben. Solange es fehlt, erscheint ein Hinweis unter „Lücken & Hinweise“. |
| keine | Optional. |

Grauer, kursiver Text in einem leeren Feld ist ein **Beispiel**, kein vorausgefüllter Wert. Er verschwindet, sobald Sie tippen. Die Regel, worauf es ankommt, steht dauerhaft unter dem Feld.

## Planung

### Projektauftrag
Hier stehen Ziel, Umfang, Budget, Termine, Toleranzen, Erfolgskriterien und Rahmenbedingungen. Änderungen werden im Verlauf festgehalten. Im Abschnitt **Versionen** am Ende der Seite halten Sie bewusst eine neue Fassung des Auftrags fest (Version, Datum, Änderung, Freigabe).

Der aufklappbare Hilfetext oben auf der Seite erklärt, wie Sie die Felder gut ausfüllen, mit Beispielen aus dem Demo-Projekt. Fehlen empfohlene Angaben, zeigt die Seite sie im Kasten **Noch offen**. Empfohlen sind Auftraggeber, Projektleitung, Start und Ende, Budgetrahmen, Freigabedatum, Ausgangslage, Hauptziel, Umfang (enthalten und nicht enthalten), beide Toleranzen und mindestens ein Erfolgskriterium mit Messgröße, Zielwert und Messmethode.

### Stakeholder
Eine Zeile je Person oder Gruppe: Einfluss, Interesse, Haltung, Erwartung, Befürchtung, Strategie. Die Anwendung ordnet sie in einer **Matrix** ein (eng steuern, zufriedenstellen, einbeziehen, beobachten) und erinnert an überfällige Kontakte. Unter **Erwartungen** halten Sie fest, was jemand erwartet und was Sie geantwortet haben.

Empfohlen sind Name, Rolle im Projekt, Kernerwartung, Strategie und Kontaktverantwortlicher. Bei skeptischer Haltung weist die Anwendung zusätzlich darauf hin, wenn keine Befürchtung erfasst ist. Fehlendes zeigt die Detailseite im Kasten **Noch offen** und „Lücken & Hinweise“ unter „Stakeholder“. Der Hilfetext im Register und im Formular erklärt mit einem Beispiel aus dem Demo-Projekt, wie ein guter Eintrag aussieht.

### Arbeitspakete und RACI
Arbeitspakete bilden den Projektstrukturplan (`AP-1`, `AP-2.1` …) mit Zeitraum, Aufwand (Plan, Ist, Rest) und Status. Aufwand und Fortschritt von Oberpaketen werden aus den Unterpaketen summiert. In der **RACI-Matrix** legen Sie pro Paket fest, wer verantwortet (A, genau eine Person), wer ausführt (R), wer gefragt wird (C) und wer informiert wird (I). Die Anwendung prüft, ob jedes Paket genau ein A und mindestens ein R hat.

Bei Paketen ohne Unterpakete sind Ziel/Ergebnis, Endtermin und Planaufwand empfohlen. Fehlendes zeigt die Detailseite unter **Noch offen**, zusammen mit einem fehlenden Verantwortlichen (A) aus der RACI-Matrix und Terminüberschneidungen mit Vorgängerpaketen.

### Meilensteine
Ein Meilenstein hat Plantermin, Prognose, Verantwortlichen, Abnahmeverantwortlichen und Abnahmekriterien. Empfohlen sind Plantermin, Verantwortlicher, „Abnahme durch“ und Abnahmekriterien. Fehlen sie bei einem offenen Meilenstein, zeigt die Detailseite sie unter **Noch offen** an. Der Hilfetext erklärt, was einen guten Meilenstein ausmacht, mit einem Beispiel aus dem Demo-Projekt. **Verschieben Sie einen Termin, müssen Sie die Verschiebung begründen**; sie landet in der Terminhistorie (Reiter „Terminhistorie“). Den Status eines Meilensteins setzt normalerweise die Abnahme (siehe unten).

## Steuerung

### Aufgaben
Eine Aufgabe hat einen Verantwortlichen, ein Fälligkeitsdatum und ein erwartetes Ergebnis. Über die Sichten „Heute und überfällig“, „Nächste 14 Tage“, „Blockiert“ und „Nach Verantwortlichem“ behalten Sie den Überblick. Den Status ändern Sie direkt in der Liste.

Empfohlen sind Verantwortlicher, Fälligkeitsdatum und erwartetes Ergebnis. Steht eine Aufgabe auf „blockiert“, ohne dass in den Notizen steht, woran es hängt, weist die Anwendung ebenfalls darauf hin. Fehlendes zeigt die Detailseite unter **Noch offen**.

### RAID-Log
Vier Arten in einer Liste: **R**isiken (Wahrscheinlichkeit × Auswirkung ergibt den Risikowert), **A**nnahmen, **I**ssues (eingetretene Probleme) und **D**ependencies (Abhängigkeiten). Mit **Geprüft** vermerken Sie, dass Sie einen Eintrag angesehen haben; nach 14 Tagen ohne Prüfung erscheint ein Hinweis. Tritt ein Risiko ein, wandeln Sie es mit **In Issue umwandeln** um.

Was empfohlen ist, hängt von der Art ab:

| Art | Empfohlen |
|---|---|
| Risiko | Wahrscheinlichkeit, Auswirkung, Maßnahme, Verantwortlicher |
| Annahme | Prüftermin, Verantwortlicher, Konsequenz, wenn sie falsch ist |
| Issue | Maßnahme, Verantwortlicher, Frist |
| Abhängigkeit | Von → An, Zusage, Kontaktperson, Bedarfstermin |

Der Hilfetext zeigt für die jeweilige Art Regeln und ein Beispiel. Fehlendes zeigt die Detailseite unter **Noch offen**.

### Entscheidungen
Halten Sie fest, **wer was warum entschieden hat**. Offene Entscheidungen haben eine Frist und eine Folge, falls sie zu spät fällt. Tritt eine neue Entscheidung an die Stelle einer alten, markieren Sie die alte als „überholt“.

Was empfohlen ist, hängt vom Status ab: Solange eine Entscheidung **vorgeschlagen** ist, sind es Optionen, Empfehlung, Entscheider und Frist. Ist sie **beschlossen**, sind es der Beschluss selbst und die Begründung. Bei **überholt** ist es die Entscheidung, die sie ersetzt. Das Formular markiert die Felder für den Status, mit dem Sie es öffnen. Der Abschnitt „Überholt“ erscheint erst, wenn Sie den Status „überholt“ wählen.

### Änderungen (Änderungsanträge)
Jeder Änderungswunsch wird als Antrag erfasst, mit Aufwand, **Zusatzkosten** und Terminfolge. Innerhalb der Toleranz entscheiden Sie, darüber entscheiden Auftraggeber oder Lenkungskreis; die Anwendung weist darauf hin. Die Summen genehmigter Änderungen fließen in die Budget-Ampel ein. Ist-Kosten erfasst die Anwendung nicht, nur Plan- und Änderungskosten.

Empfohlen sind immer Antragsteller, Beschreibung und Begründung, ab „bewertet“ zusätzlich Optionen und Entscheider, nach der Entscheidung der Entscheider und die Begründung der Entscheidung. Das Formular markiert die Felder für den Status, mit dem Sie es öffnen; „Umgesetzt am“ erscheint erst beim Status „umgesetzt“. Die Detailseite zeigt unter **Noch offen** auch die übrigen Hinweise, zum Beispiel eine Toleranzüberschreitung oder den fehlenden Eintrag im Entscheidungslog.

### Lieferanten, Lieferungen, Mängel
Pro Lieferant gibt es eine Checkliste für den Start, Lieferungen (`L-01.1`) und Mängel (`MG-001`). Die Anwendung weist darauf hin, wann Sie nachfragen sollten, und färbt die Lieferantenampel nach der schlechtesten Lieferung.

Empfohlen sind beim Lieferanten Leistung, Ansprechpartner, Eskalationskontakt und interner Verantwortlicher, bei einer Lieferung Fälligkeit (solange sie nicht geliefert ist) und Abnahmekriterien, bei einem Mangel die Frist für die Nachbesserung. Haben Sie bei einer Firma mehrere Ansprechpartner (zum Beispiel für Vertrag, Technik und Installation), legen Sie diese als Stakeholder an und verknüpfen sie auf der Lieferantenseite.

### Schnittstellen
Beschreiben Sie jede Schnittstelle (Anbieter, Verbraucher, Protokoll, Sicherheit, Datenschutz). Ist eine Spezifikation **eingefroren**, können Sie sie nur noch mit einem genehmigten Änderungsantrag (CR-ID) ändern. Offene Fragen verwalten Sie unter **Fragen** (`Q-001`).

Empfohlen sind immer Anbieter, Konsument, Zweck, Verantwortlicher und „testbar ab“. Ab „abgestimmt“ kommen der Fundort der Spezifikation und das Abstimmungsdatum dazu. Bei offenen Fragen sind Adressat und Frist empfohlen, bei beantworteten die Antwort. Das Formular markiert die Felder für den Stand, mit dem Sie es öffnen.

## Änderungsverlauf auf jeder Seite

Am Ende jeder Detailseite (Aufgabe, Risiko, Besprechung, Meilenstein, Projektauftrag …) steht der aufklappbare Abschnitt **Änderungsverlauf**. Ein Klick öffnet ihn; erst dann werden die Einträge geladen, die Seite bleibt also schnell.

Jeder Block zeigt **wann** (Datum und Uhrzeit auf die Sekunde), **wer** (der Bearbeitername aus den [Einstellungen](#einstellungen-und-bearbeitername)) und **was**: angelegt, geändert, archiviert oder wiederhergestellt, jeweils mit dem bisherigen Wert (durchgestrichen) und dem neuen. Was zu einer Aktion gehört, steht zusammen, zum Beispiel alle Felder, die Sie mit einem Klick auf „Speichern“ geändert haben. Auch Teile eines Eintrags erscheinen hier, etwa „Teilnehmer … entfernt“ bei einer Besprechung oder „Checklistenpunkt … hinzugefügt“ bei einem Arbeitspaket. Hat eine Aktion andere Einträge mitgeändert, wird das genannt, zum Beispiel „Meilenstein M-02 … geändert“ bei einer Abnahme.

Lange Texte sind eingeklappt; ein Klick zeigt sie vollständig. Einträge aus der Zeit vor Einführung dieser Funktion zeigen „Unbekannt“ als Bearbeiter. Ein Zurücksetzen auf einen früheren Stand gibt es nicht; der Verlauf dient der Nachvollziehbarkeit.

## Verlauf

### Besprechungen und Protokolle
Legen Sie ein Protokoll mit Teilnehmern, Ergebnissen und offenen Punkten an. Status: Entwurf, versendet, genehmigt. Die Anwendung erinnert, wenn ein Protokoll nicht innerhalb von 24 Stunden verschickt wurde; Einwände sind innerhalb von drei Arbeitstagen möglich. Die Anwendung **versendet nichts**; Sie verschicken das Protokoll selbst und setzen den Status.

**Protokoll → Aufgaben, Entscheidungen, Risiken:** Auf der Protokollseite wählen Sie **Aus dem Protokoll übernehmen**. In einer Tabelle tragen Sie Zeilen für Aufgaben, Entscheidungen und RAID-Einträge ein (Titel, Verantwortlicher, Datum; bei Aufgaben auch das erwartete Ergebnis). Alles wird in **einem Schritt** angelegt. Stimmt eine Zeile nicht, wird **nichts** angelegt, und Sie sehen, welche Zeile den Fehler hat. Die neuen Objekte sind mit dem Protokoll verknüpft.

**Agenda vorab verschicken:** Legen Sie das Protokoll schon vor der Besprechung als Entwurf an, mit dem künftigen Datum und der Agenda. Die Anwendung verschickt nichts selbst. Öffnen Sie deshalb die **Druckansicht**: Vor der Besprechung zeigt sie eine Einladung mit Agenda, die Sie als PDF speichern (<kbd>Strg</kbd>+<kbd>P</kbd>) oder in Ihre Mail kopieren. In der Besprechung ergänzen Sie im selben Entwurf die Ergebnisse. Die Druckansicht nennt oben auf jeder Seite, wer wann gedruckt hat, und im Kopf des Protokolls, wer es angelegt hat. Das Feld „Protokoll“ ist mit Ihrem Bearbeiternamen vorbelegt, wenn der Regeltermin niemanden vorgibt. Danach zeigt dieselbe Druckansicht das vollständige Protokoll mit den übernommenen Aufgaben, Entscheidungen und RAID-Einträgen und dem Hinweis auf die Einwandfrist, bereit zum Versand an den Verteiler. Bei Regelterminen geht es schneller über Kommunikationsplan → Termin → **Protokoll anlegen**: Titel, Leitung, Protokollführung, Teilnehmer und „Ziel / Agenda“ des Termins sind dann vorbelegt.

Empfohlen sind Leitung, Verteiler und Ergebnisse. Ergebnisse gelten erst ab dem Besprechungstag als fehlend. Außerdem sollte mindestens ein Teilnehmer erfasst sein, ob als angekreuzter Stakeholder oder als Freitext.

### Projekttagebuch
Das Tagebuch ist das Gedächtnis des Projekts. **Ein gespeicherter Eintrag wird nie geändert.** Korrekturen und Ergänzungen fügen Sie als Zusatz mit Zeitstempel unter dem Eintrag an („Ergänzen“). Es gibt Tageseinträge und **Wochenrückblicke** (die Felder des Rückblicks erscheinen im Formular erst, wenn Sie als Art „Wochenrückblick“ wählen) (Ampel, Erreicht, Nicht erreicht, neue Risiken, nächste Woche, Stimmung). Archivieren geht nur mit Begründung.

Weil gespeicherte Einträge unveränderlich sind, gibt es im Tagebuch keine Markierung „empfohlen“ und keine Hinweise auf fehlende Angaben. Der Hilfetext und die Beispiele im Formular zeigen, was ein guter Eintrag enthält. Prüfen Sie ihn vor dem Speichern. Erinnert wird nur an einen fehlenden Wochenrückblick.

### Statusberichte
Unter „Statusberichte“ → **Neu** erzeugen Sie einen Bericht. Die Anwendung schlägt Ampeln, Kennzahlen, Erreichtes und Geplantes aus Ihren Daten vor; Sie streichen und ergänzen. Mit dem Speichern wird der Bericht **eingefroren**: Er ist nicht mehr änderbar, auch der Datenstand bleibt erhalten. So bleibt nachvollziehbar, was Sie wann berichtet haben.

- **Korrigieren:** Öffnen Sie den Bericht und wählen Sie **Neue Version (Korrektur)**. Es entsteht ein neuer Bericht mit höherer Versionsnummer; der alte bleibt bestehen.
- **Drucken:** Öffnen Sie den Bericht und wählen Sie **Druckansicht**. Dort können Sie über den Browser drucken (<kbd>Strg</kbd>+<kbd>P</kbd>) oder als PDF speichern. Jede Seite trägt oben eine Kopfzeile mit Projekt, Bericht und „Gedruckt am … von …“ (Ihr Bearbeitername). Schalten Sie im Druckdialog die Kopf- und Fußzeilen des Browsers aus.
- **Verfasser:** Das Feld „Verfasser“ ist mit Ihrem Bearbeiternamen vorbelegt (ohne Namen mit der Projektleitung). Zusätzlich zeigen Bericht und Ausdruck „Gespeichert von … am …“: Das steht im Prüfprotokoll und lässt sich nicht ändern, auch nicht nach einem Import auf einem anderen Rechner.
- **Versand:** Die Anwendung verschickt nichts. Mit „versendet“ vermerken Sie, dass Sie den Bericht verschickt haben; das aktualisiert den Kommunikationsplan.

Wie beim Tagebuch gibt es keine Markierung „empfohlen“, weil gespeicherte Berichte unveränderlich sind. Der Hilfetext erklärt, was einen guten Bericht ausmacht: Daten vorher pflegen, Gesamteinschätzung in zwei Sätzen, jede gelbe oder rote Ampel kommentieren. Prüfen Sie den Bericht vor dem Speichern.

### Abnahmen
Eine Abnahme gehört zu einem Meilenstein. Die Abnahmekriterien des Meilensteins werden als Prüfliste übernommen; Sie bewerten jedes Kriterium und erfassen Mängel mit Schweregrad, Frist und Verantwortlichem. Das **Ergebnis setzt den Meilensteinstatus**:

| Abnahmeergebnis | Meilenstein wird |
|---|---|
| offen | in Abnahme |
| abgenommen | abgenommen |
| mit Mängeln | abgenommen (Mängel mit Frist bleiben offen) |
| nicht abgenommen | in Arbeit |

Eine neue, noch offene Abnahme stuft einen bereits abgenommenen Meilenstein nicht zurück.

Empfohlen ist immer die abnehmende Person. Je nach Ergebnis kommen weitere Angaben dazu: das Datum, solange die Abnahme offen ist, die Frist für die Nachbesserung bei „mit Mängeln“, Begründung und Neutermin bei „nicht abgenommen“. Das Formular markiert die Felder für das Ergebnis, mit dem Sie es öffnen. „Nachbesserung bis“ erscheint erst, wenn Sie „mit Mängeln“ wählen, Neutermin und Begründung erst bei „nicht abgenommen“.

### Lessons Learned
Erkenntnisse und **Retros** nach Meilensteinen. Maßnahmen legen Sie direkt als Aufgabe an. Auf der Liste weist die Anwendung auf abgenommene Meilensteine ohne Retro hin.

Empfohlen sind bei einer **Erkenntnis** „Was ist passiert?“, die Empfehlung für künftige Projekte und die Kategorie, bei einer **Retro** der Meilenstein und die Maßnahmen („Was probieren wir ab jetzt anders?“). Das Formular markiert die Felder für die Art, mit der Sie es öffnen, und der Hilfetext zeigt die passenden Regeln und ein Beispiel aus dem Demo-Projekt. Felder, die nur zu einer Art gehören, blendet das Formular aus, sobald Sie die andere Art wählen: Bei einer Retro sind „Was ist passiert?“, Ursache, Empfehlung und Bereiche ausgeblendet, bei einer Erkenntnis „Was probieren wir ab jetzt anders?“. Schon eingetragene Inhalte bleiben erhalten.

### Kommunikationsplan
Drei Reiter: **Regeltermine** (zum Beispiel Jour fixe, Lenkungskreis), **Berichte** (wer bekommt welchen Bericht wie oft) und **Stakeholder** (Informationsbedarf und Kanal je Person). Fällige Berichte erscheinen als Hinweis.

Empfohlen sind bei Regelterminen Rhythmus, Teilnehmer, Ziel / Agenda, Leitung und Protokoll, bei Berichten Empfänger und Verantwortlicher, je Stakeholder Info-Bedarf, Kanal, Rhythmus und Verantwortlicher. „Ziel / Agenda“ eines Regeltermins wird beim **Protokoll anlegen** als Agenda übernommen.

### Glossar
Abkürzungen und Fachbegriffe. Gedacht für alle Beteiligten und für Ihre Vertretung. Empfohlen ist die Bedeutung; doppelte Begriffe meldet die Anwendung ebenfalls.

## Zeitleiste

Die **Zeitleiste** (Menü „Überblick“) zeigt das Projekt in zeitlicher Reihenfolge.

- Oben stehen die **Meilensteine nach Monaten**: ◇ Plantermin, ▲ Prognose (nur wenn sie abweicht), ● Tag der Abnahme.
- Darunter folgen die **Ereignisse** nach Monaten: Meilensteine, Terminverschiebungen (mit Begründung), Abnahmen, Entscheidungen, Statusberichte, abgeschlossene Wochenreviews und eine Auswahl aus dem Tagebuch (Wochenrückblicke und Tage mit gelber oder roter Ampel). Besprechungen blenden Sie bei Bedarf ein.
- Die Zeile **Heute** trennt Vergangenes von Kommendem.
- **Filter** nach Ereignisart und Zeitraum stehen in der Adresse; Sie können die Seite als Lesezeichen speichern.

## Suche

Das Suchfeld oben durchsucht **alle** Bereiche des aktuellen Projekts: Aufgaben, RAID, Entscheidungen, Änderungen, Arbeitspakete, Meilensteine, Stakeholder, Lieferanten, Lieferungen, Mängel, Schnittstellen, Fragen, Besprechungen, Tagebuch, Abnahmen, Lessons, Glossar, Statusberichte und Heads-up-Notizen.

- Geben Sie ein oder mehrere Wörter ein. Gefunden wird, was **alle** Wörter enthält; Wortanfänge genügen.
- Groß- und Kleinschreibung und Umlaute spielen keine Rolle. „pruefung“ findet „Prüfung“.
- Geben Sie eine **ID** ein (`R-007`, `AP-2.1`), steht das Objekt mit dieser ID ganz oben.
- Treffer sind nach Art gruppiert und zeigen ID, Titel, Status und einen Textausschnitt mit markiertem Treffer.
- **Archivierte** Einträge werden nur mit „Archiv einbeziehen“ durchsucht.
- Sonderzeichen wie Anführungszeichen oder Klammern sind unproblematisch; sie werden ignoriert.

## Einarbeitung und Übergabe (Vertretung)

Unter „Einarbeitung“ stellt die Anwendung zusammen, was eine Vertretung wissen muss: Lesereihenfolge, wichtigste Fakten, Regeltermine, Fälligkeiten der nächsten 28 Tage, Eskalationswege und offene Zusagen. Sie pflegen nur zwei Dinge selbst:

- das **Übergabeprotokoll** (Zeitraum, Vertretung, Notfallkontakt, besondere Hinweise, mündliche Zusagen)
- die **Zugangsfundorte** (System, **wo** der Zugang liegt, wer ihn vergibt)

> **Keine Passwörter!** Tragen Sie nie Passwörter ein, nur Fundorte („Passwortmanager, Tresor Projekt X“). Die Anwendung warnt, wenn eine Eingabe nach einem Passwort aussieht (zum Beispiel „Passwort: …“). Die Warnung blockiert nichts; entfernen müssen Sie den Wert selbst.

### Heads-up
Unter „Heads-up“ stehen kurze Notizen, die in keine Tabelle passen („Urlaub im Kernteam“, „Wartungsfenster am Sonntag“). Sie erscheinen auf der Startseite, bis das Ablaufdatum erreicht ist oder Sie sie als erledigt markieren.

## Einstellungen und Bearbeitername

Unten links in der Seitenleiste steht Ihr Name („Bearbeiter: …“). Ein Klick darauf öffnet die **Einstellungen**. Solange noch kein Name eingetragen ist, steht dort hervorgehoben „Bearbeitername festlegen“.

**Wozu?** Die Anwendung hat keine Anmeldung. Damit trotzdem nachvollziehbar bleibt, wer etwas geändert hat, tragen Sie hier einmal Ihren Namen ein. Er wird bei Änderungen im Verlauf vermerkt und erscheint auf Ausdrucken als erstellende Person. Das ist besonders wichtig, wenn ein Projekt exportiert und auf einem anderen Rechner von jemand anderem weiterbearbeitet wird.

Der Name gilt für diese Installation (alle Projekte auf diesem Rechner), nicht für ein einzelnes Projekt. Daneben zeigt die Seite eine automatisch vergebene **Kennung dieser Installation**. Sie unterscheidet zwei Personen mit gleichem Namen auf verschiedenen Rechnern.

Jede Änderung an einem Projekt wird mit Zeitpunkt, Ihrem Namen und dem Stand vorher und nachher in einem **Prüfprotokoll** festgehalten, auch Änderungen, die im Änderungsverlauf einer Seite bisher nicht auftauchen (zum Beispiel Teilnehmer einer Besprechung oder Verknüpfungen). Das Protokoll lässt sich nicht bearbeiten oder löschen und wandert beim Export mit dem Projekt mit.

Der Name ist eine Kennzeichnung, kein Schutz: Wer am selben Rechner arbeitet, kann ihn ändern. Bereits gespeicherte Einträge behalten den Namen, der beim Speichern eingetragen war.

## Desktop-Anwendung

Die Anwendung gibt es auch als eigenständiges Programm für Windows, macOS und Linux. Es sieht genauso aus und kann dasselbe wie die Browser-Version, braucht aber weder Terminal noch Browser. Wie Sie es bauen und installieren, beschreibt `docs/desktop.md` im Projektordner.

**Starten und beenden:** Starten Sie „Projektleitung“ über das Startmenü, das Dock oder das Anwendungsmenü. Schließen Sie das Fenster, ist die Anwendung beendet und alle Daten sind sauber gespeichert. Ein zweiter Start öffnet kein zweites Fenster, sondern holt das vorhandene nach vorn.

**Wo liegen meine Daten?** Im Benutzerordner, nicht im Programmordner: unter Windows `%APPDATA%\Projektleitung\data` (portable Version aus dem ZIP: Ordner `Projektleitung-Daten` im selben Ordner wie `Projektleitung.exe`), unter macOS `~/Library/Application Support/Projektleitung/data`, unter Linux `~/.config/Projektleitung/data`. **Hilfe → Über Projektleitung** zeigt die genauen Pfade, **Datei → Datenordner öffnen** öffnet den Ordner. Deinstallieren löscht die Daten nicht.

**Menü:**

- **Datei:** Startseite, Einstellungen, **Sicherung aller Projekte erstellen**, Daten- und Sicherungsordner öffnen, Drucken, Beenden.
- **Bearbeiten:** Rückgängig, Ausschneiden, Kopieren, Einfügen. Dasselbe bietet die rechte Maustaste, in Textfeldern mit Rechtschreibvorschlägen.
- **Ansicht:** Zurück und Vorwärts (auch <kbd>Alt</kbd>+<kbd>←</kbd>/<kbd>→</kbd> oder die Maustasten), Neu laden, Vergrößern und Verkleinern.
- **Hilfe:** dieses Handbuch (<kbd>F1</kbd>), Protokollordner, Versionsinfo.

**Drucken und PDF:** Die Schaltfläche **Drucken** auf einer Seite, **Datei → Drucken …** oder <kbd>Strg</kbd>+<kbd>P</kbd> (macOS: <kbd>⌘</kbd>+<kbd>P</kbd>) öffnen eine **Druckvorschau** in einem eigenen Fenster. Dort sehen Sie alle Seiten so, wie sie gedruckt werden (A4, mit Kopfzeile auf jeder Seite). Im Menü der Vorschau (unter macOS im Menü „Datei“):

- **Drucken …** (<kbd>Strg</kbd>+<kbd>P</kbd>) öffnet den Druckdialog Ihres Systems mit Druckerauswahl.
- **Als PDF speichern …** (<kbd>Strg</kbd>+<kbd>S</kbd>) speichert genau diese Vorschau als PDF-Datei. Einen PDF-Drucker brauchen Sie dafür nicht.
- **Schließen** (<kbd>Esc</kbd>).

Oben rechts zeigt die Vorschau zusätzlich eigene Symbole zum Herunterladen und Drucken. Verwenden Sie bevorzugt die Menüeinträge.

**Exportieren:** Beim Export fragt die Anwendung, wohin die Datei `*.plprojekt` gespeichert werden soll.

**Projekte aus der Browser-Version übernehmen:** Exportieren Sie jedes Projekt in der Browser-Version und importieren Sie es in der Desktop-Anwendung (siehe [Projekte exportieren und importieren](#projekte-exportieren-und-importieren)).

Links auf fremde Internetseiten öffnen sich in Ihrem normalen Browser.

## Datensicherung und Wiederherstellung

Jedes Projekt liegt in einer eigenen Datei (`data/projects/<Projekt-ID>/project.db`). `data/app.db` enthält die Projektliste (ein Hilfsverzeichnis, das beim Start bei Bedarf neu aufgebaut wird) und die [Einstellungen](#einstellungen-und-bearbeitername). Geht `app.db` verloren, sind keine Projektdaten betroffen; Sie tragen dann nur Ihren Namen erneut ein, und die Installation erhält eine neue Kennung.

**Sichern:**

```
npm run backup
```

In der [Desktop-Anwendung](#desktop-anwendung) wählen Sie stattdessen **Datei → Sicherung aller Projekte erstellen**. Das sichert alle Projekte (auch archivierte). Die Sicherungen landen im Ordner `data/backups/<Projekt-ID>/` (oder `BACKUP_DIR`) als `project-JJJJMMTT-HHMMSS.db`. Sie sind auch bei laufender Anwendung konsistent. Die Startseite und die Wochenreview weisen darauf hin, wenn die letzte Sicherung des aktiven Projekts mehr als sieben Tage alt ist. Kopieren Sie Sicherungen zusätzlich auf ein anderes Laufwerk oder in die Unternehmensablage.

**Wiederherstellen (eine Datei zurückkopieren):**

1. Anwendung beenden (<kbd>Strg</kbd>+<kbd>C</kbd> im Terminal bzw. Fenster der Desktop-Anwendung schließen).
2. Die aktuelle `data/projects/<Projekt-ID>/project.db` zur Sicherheit umbenennen. Vorhandene Dateien `project.db-wal` und `project.db-shm` im selben Ordner löschen.
3. Die gewünschte Sicherung nach `data/projects/<Projekt-ID>/project.db` kopieren.
4. Anwendung wieder starten.

Eine Wiederherstellung innerhalb der Anwendung gibt es nicht.

**Hinweis für Fachleute:** Projektdaten lassen sich nur über die Anwendung ändern. Ein SQLite-Werkzeug (zum Beispiel DB Browser) kann die Dateien lesen; Änderungen scheitern dort mit „no such function: audit_actor“, weil jede Änderung ins Prüfprotokoll geschrieben wird.

## Projekte exportieren und importieren

So nehmen Sie **ein einzelnes Projekt** auf einen anderen Rechner mit, auf dem die Anwendung ebenfalls läuft:

1. **Exportieren:** Unter „Projekte“ in der Zeile des Projekts auf **Exportieren** klicken. Ihr Browser speichert eine Datei wie `Projektname-2026-11-29.plprojekt`. Sie enthält das Projekt mit allen Daten und ist auch bei laufender Anwendung vollständig.
2. Die Datei auf den anderen Rechner übertragen (USB-Stick, Netzlaufwerk). Behandeln Sie sie wie die Projektdaten selbst: Sie ist nicht verschlüsselt.
3. **Importieren:** Dort unter „Projekte“ oben auf **Importieren** klicken, die Datei auswählen und **Datei prüfen**. Die Anwendung zeigt, was die Datei enthält (Projekt, Auftraggeber, Exportzeitpunkt, letzte Änderung). Bis hierhin wurde nichts verändert.
4. Mit **Importieren** bestätigen. Danach ist das Projekt das aktive Projekt. Im Prüfprotokoll steht, wer es wann importiert hat und von wem die Datei exportiert wurde; Änderungen vom anderen Rechner behalten den Namen ihres Bearbeiters.

**Wenn es das Projekt dort schon gibt:** Jedes Projekt behält beim Export seine Projekt-ID. Hat der Zielrechner ein Projekt mit derselben ID (zum Beispiel weil Sie es früher schon einmal übertragen haben), erscheint eine Warnung mit der letzten Änderung beider Stände. Ist der vorhandene Stand neuer als die Datei, wird das deutlich hervorgehoben. Sie wählen:

- **Abbrechen:** Es bleibt alles, wie es ist.
- **Vorhandenes überschreiben:** Das vorhandene Projekt wird vollständig durch den Inhalt der Datei ersetzt. Vorher legt die Anwendung automatisch eine Sicherung des bisherigen Stands an (siehe Datensicherung); die Meldung nennt ihren Dateinamen.
- **Als Kopie importieren:** Die Datei wird als zusätzliches Projekt „Name (Kopie)“ mit neuer Projekt-ID angelegt, das vorhandene bleibt unverändert. Praktisch, um zwei Stände zu vergleichen.

Änderungen werden **nicht zusammengeführt**. Arbeiten Sie deshalb nicht auf zwei Rechnern gleichzeitig am selben Projekt, sondern übergeben Sie es bewusst: exportieren, auf dem anderen Rechner überschreiben, dort weiterarbeiten.

Die Anwendung nimmt nur unveränderte Projektdateien an. Stammt die Datei aus einer älteren Programmversion, wird sie beim Import auf den aktuellen Stand gebracht. Stammt sie aus einer **neueren**, lehnt die Anwendung sie ab; aktualisieren Sie dann zuerst die Anwendung auf dem Zielrechner.

**Alle Daten auf einen anderen Rechner mitnehmen:** Anwendung beenden und den ganzen Ordner `data/` kopieren. Auf dem anderen Rechner das Repository klonen, `npm install` ausführen, den Ordner `data/` hineinkopieren und starten. Die Anwendung muss dort mindestens denselben Stand haben; ein Projekt aus einer neueren Version erscheint in der Projektliste als „Nicht lesbar“ (dann das Repository aktualisieren).

## Demo-Daten

Zum Ausprobieren gibt es ein fertiges Demo-Projekt:

```
npm run seed:demo
```

Es wird als normales Projekt neben Ihren eigenen angelegt und erscheint im Projektumschalter oben links (nach dem Neuladen der Seite). Alle Termine der Demo liegen relativ zu **heute**; wenn Sie die Demo später neu erzeugen (`npm run seed:demo -- --force`), stimmen Ampeln und „überfällig“ wieder. Ihre eigenen Projekte werden dabei nie verändert. Wenn Sie die Demo nicht mehr brauchen, archivieren Sie sie unter „Projekte“.

## Häufige Fragen

**Warum ist meine Ampel rot, obwohl ich nichts geändert habe?** Termine laufen weiter: Ein Meilenstein, dessen Termin gestern war, ist heute überfällig. Öffnen Sie die Ampel, dort stehen die Gründe.

**Kann ich eine Ampel einfach auf grün setzen?** Ja, mit Begründung (siehe „Ampel und Überschreibung“). Die Überschreibung bleibt sichtbar, bis Sie sie aufheben.

**Ich habe etwas falsch eingetragen. Was tun?** Fast alles können Sie bearbeiten. Ausnahmen sind absichtlich eingefroren: gespeicherte Statusberichte (neue Version anlegen) und Tagebucheinträge (mit „Ergänzen“ korrigieren).

**Wie lösche ich einen Eintrag?** Archivieren Sie ihn. Er verschwindet aus den Listen, bleibt aber für Verlauf und Verknüpfungen erhalten und lässt sich wiederherstellen.

**Die Suche findet etwas nicht.** Prüfen Sie, ob es archiviert ist („Archiv einbeziehen“). Suchen Sie nach Wortanfängen und mit weniger Wörtern. Ein Eintrag aus einem anderen Projekt erscheint nur nach dem Projektwechsel.

**Es erscheint eine Fehlerseite mit einer Fehler-ID.** Laden Sie die Seite neu. Hilft das nicht, notieren Sie die Fehler-ID und den Zeitpunkt; die technischen Details stehen in `data/logs/app.log`. Ihre gespeicherten Daten sind nicht betroffen.

**Meldung „Die Anfrage konnte nicht bestätigt werden.“** Das Sicherheitstoken der Seite ist abgelaufen, zum Beispiel weil die Seite sehr lange offen war. Laden Sie die Seite neu und versuchen Sie es erneut.

**Kann ich mehrere Projekte führen?** Ja. Oben links wechseln Sie das Projekt. Die Daten sind strikt getrennt.

## Grenzen

- **Keine Passwörter speichern.** Nur Fundorte.
- **Kein Mehrbenutzerbetrieb, keine Anmeldung.** Die Anwendung ist für eine Person auf einem Rechner gedacht und nur über `127.0.0.1` erreichbar.
- **Kein Versand von E-Mails.** Sie verschicken Berichte und Protokolle selbst und vermerken es.
- **Keine Ist-Kosten.** Die Anwendung kennt Budget, Toleranz und Zusatzkosten aus Änderungsanträgen, aber keine gebuchten Kosten.
- **Kein Import und Export** von Projektdaten aus Markdown-Dateien; die Datensicherung läuft über die Projektdatenbank. Ganze Projekte übertragen Sie als Datei (siehe „Projekte exportieren und importieren“).
- **Kein Zusammenführen** von Ständen: Ein Import ersetzt ein vorhandenes Projekt vollständig oder legt eine Kopie an.
- **Keine automatische Wiederherstellung** aus der Anwendung heraus (siehe Datensicherung).
