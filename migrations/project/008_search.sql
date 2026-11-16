-- Globale Suche (M6): FTS5-Index über alle Objekttypen der REGISTRY (src/services/references.js).
-- Der Index wird durch Trigger aktuell gehalten, damit auch Schreibzugriffe außerhalb von
-- register.js (Protokollübernahme, Seed, Verknüpfungen) nie am Index vorbeigehen.
-- Neue Objekttypen: Trigger analog ergänzen (neue Migration) und REGISTRY/nav.js pflegen.
-- Hinweis: Diese Datei wurde aus der REGISTRY erzeugt; nie nachträglich ändern.
CREATE VIRTUAL TABLE search_index USING fts5(
  project_id UNINDEXED, type UNINDEXED, ref_id UNINDEXED, archived UNINDEXED,
  code, title, body,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- stakeholder
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'stakeholder', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.name, ''), NULLIF(t.function_area, ''), NULLIF(t.role, ''), ''), COALESCE(t.expectation, '') || ' ' || COALESCE(t.fear, '') || ' ' || COALESCE(t.strategy, '') || ' ' || COALESCE(t.contact_note, '') FROM stakeholders t;

CREATE TRIGGER search_stakeholders_ai AFTER INSERT ON stakeholders BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'stakeholder', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.name, ''), NULLIF(NEW.function_area, ''), NULLIF(NEW.role, ''), ''), COALESCE(NEW.expectation, '') || ' ' || COALESCE(NEW.fear, '') || ' ' || COALESCE(NEW.strategy, '') || ' ' || COALESCE(NEW.contact_note, ''));
END;
CREATE TRIGGER search_stakeholders_au AFTER UPDATE ON stakeholders BEGIN
  DELETE FROM search_index WHERE type = 'stakeholder' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'stakeholder', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.name, ''), NULLIF(NEW.function_area, ''), NULLIF(NEW.role, ''), ''), COALESCE(NEW.expectation, '') || ' ' || COALESCE(NEW.fear, '') || ' ' || COALESCE(NEW.strategy, '') || ' ' || COALESCE(NEW.contact_note, ''));
END;
CREATE TRIGGER search_stakeholders_ad AFTER DELETE ON stakeholders BEGIN
  DELETE FROM search_index WHERE type = 'stakeholder' AND ref_id = OLD.id;
END;

-- work_package
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'work_package', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.goal, '') || ' ' || COALESCE(t.inputs, '') || ' ' || COALESCE(t.open_points, '') || ' ' || COALESCE(t.risks_note, '') FROM work_packages t;

CREATE TRIGGER search_work_packages_ai AFTER INSERT ON work_packages BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'work_package', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.goal, '') || ' ' || COALESCE(NEW.inputs, '') || ' ' || COALESCE(NEW.open_points, '') || ' ' || COALESCE(NEW.risks_note, ''));
END;
CREATE TRIGGER search_work_packages_au AFTER UPDATE ON work_packages BEGIN
  DELETE FROM search_index WHERE type = 'work_package' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'work_package', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.goal, '') || ' ' || COALESCE(NEW.inputs, '') || ' ' || COALESCE(NEW.open_points, '') || ' ' || COALESCE(NEW.risks_note, ''));
END;
CREATE TRIGGER search_work_packages_ad AFTER DELETE ON work_packages BEGIN
  DELETE FROM search_index WHERE type = 'work_package' AND ref_id = OLD.id;
END;

-- milestone
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'milestone', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.acceptance_criteria, '') || ' ' || COALESCE(t.notes, '') FROM milestones t;

CREATE TRIGGER search_milestones_ai AFTER INSERT ON milestones BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'milestone', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.acceptance_criteria, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_milestones_au AFTER UPDATE ON milestones BEGIN
  DELETE FROM search_index WHERE type = 'milestone' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'milestone', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.acceptance_criteria, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_milestones_ad AFTER DELETE ON milestones BEGIN
  DELETE FROM search_index WHERE type = 'milestone' AND ref_id = OLD.id;
END;

-- task
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'task', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.outcome, '') || ' ' || COALESCE(t.notes, '') FROM tasks t;

CREATE TRIGGER search_tasks_ai AFTER INSERT ON tasks BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'task', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.outcome, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_tasks_au AFTER UPDATE ON tasks BEGIN
  DELETE FROM search_index WHERE type = 'task' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'task', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.outcome, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_tasks_ad AFTER DELETE ON tasks BEGIN
  DELETE FROM search_index WHERE type = 'task' AND ref_id = OLD.id;
END;

-- raid_item
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'raid_item', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.notes, '') || ' ' || COALESCE(t.measure, '') || ' ' || COALESCE(t.basis, '') || ' ' || COALESCE(t.consequence, '') || ' ' || COALESCE(t.result, '') || ' ' || COALESCE(t.direction, '') FROM raid_items t;

CREATE TRIGGER search_raid_items_ai AFTER INSERT ON raid_items BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'raid_item', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.notes, '') || ' ' || COALESCE(NEW.measure, '') || ' ' || COALESCE(NEW.basis, '') || ' ' || COALESCE(NEW.consequence, '') || ' ' || COALESCE(NEW.result, '') || ' ' || COALESCE(NEW.direction, ''));
END;
CREATE TRIGGER search_raid_items_au AFTER UPDATE ON raid_items BEGIN
  DELETE FROM search_index WHERE type = 'raid_item' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'raid_item', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.notes, '') || ' ' || COALESCE(NEW.measure, '') || ' ' || COALESCE(NEW.basis, '') || ' ' || COALESCE(NEW.consequence, '') || ' ' || COALESCE(NEW.result, '') || ' ' || COALESCE(NEW.direction, ''));
END;
CREATE TRIGGER search_raid_items_ad AFTER DELETE ON raid_items BEGIN
  DELETE FROM search_index WHERE type = 'raid_item' AND ref_id = OLD.id;
END;

-- decision
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'decision', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.context, '') || ' ' || COALESCE(t.options, '') || ' ' || COALESCE(t.recommendation, '') || ' ' || COALESCE(t.decision, '') || ' ' || COALESCE(t.rationale, '') || ' ' || COALESCE(t.rejected, '') || ' ' || COALESCE(t.participants, '') || ' ' || COALESCE(t.source, '') || ' ' || COALESCE(t.impact, '') || ' ' || COALESCE(t.consequence_if_late, '') FROM decisions t;

CREATE TRIGGER search_decisions_ai AFTER INSERT ON decisions BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'decision', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.context, '') || ' ' || COALESCE(NEW.options, '') || ' ' || COALESCE(NEW.recommendation, '') || ' ' || COALESCE(NEW.decision, '') || ' ' || COALESCE(NEW.rationale, '') || ' ' || COALESCE(NEW.rejected, '') || ' ' || COALESCE(NEW.participants, '') || ' ' || COALESCE(NEW.source, '') || ' ' || COALESCE(NEW.impact, '') || ' ' || COALESCE(NEW.consequence_if_late, ''));
END;
CREATE TRIGGER search_decisions_au AFTER UPDATE ON decisions BEGIN
  DELETE FROM search_index WHERE type = 'decision' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'decision', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.context, '') || ' ' || COALESCE(NEW.options, '') || ' ' || COALESCE(NEW.recommendation, '') || ' ' || COALESCE(NEW.decision, '') || ' ' || COALESCE(NEW.rationale, '') || ' ' || COALESCE(NEW.rejected, '') || ' ' || COALESCE(NEW.participants, '') || ' ' || COALESCE(NEW.source, '') || ' ' || COALESCE(NEW.impact, '') || ' ' || COALESCE(NEW.consequence_if_late, ''));
END;
CREATE TRIGGER search_decisions_ad AFTER DELETE ON decisions BEGIN
  DELETE FROM search_index WHERE type = 'decision' AND ref_id = OLD.id;
END;

-- change_request
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'change_request', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.description, '') || ' ' || COALESCE(t.reason, '') || ' ' || COALESCE(t.quality_impact, '') || ' ' || COALESCE(t.new_risks, '') || ' ' || COALESCE(t.options_text, '') || ' ' || COALESCE(t.decision_reason, '') || ' ' || COALESCE(t.conditions, '') || ' ' || COALESCE(t.notes, '') FROM change_requests t;

CREATE TRIGGER search_change_requests_ai AFTER INSERT ON change_requests BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'change_request', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.description, '') || ' ' || COALESCE(NEW.reason, '') || ' ' || COALESCE(NEW.quality_impact, '') || ' ' || COALESCE(NEW.new_risks, '') || ' ' || COALESCE(NEW.options_text, '') || ' ' || COALESCE(NEW.decision_reason, '') || ' ' || COALESCE(NEW.conditions, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_change_requests_au AFTER UPDATE ON change_requests BEGIN
  DELETE FROM search_index WHERE type = 'change_request' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'change_request', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.description, '') || ' ' || COALESCE(NEW.reason, '') || ' ' || COALESCE(NEW.quality_impact, '') || ' ' || COALESCE(NEW.new_risks, '') || ' ' || COALESCE(NEW.options_text, '') || ' ' || COALESCE(NEW.decision_reason, '') || ' ' || COALESCE(NEW.conditions, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_change_requests_ad AFTER DELETE ON change_requests BEGIN
  DELETE FROM search_index WHERE type = 'change_request' AND ref_id = OLD.id;
END;

-- supplier
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'supplier', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.name, ''), ''), COALESCE(t.name, '') || ' ' || COALESCE(t.service, '') || ' ' || COALESCE(t.contract_ref, '') || ' ' || COALESCE(t.collab_notes, '') FROM suppliers t;

CREATE TRIGGER search_suppliers_ai AFTER INSERT ON suppliers BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'supplier', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.name, ''), ''), COALESCE(NEW.name, '') || ' ' || COALESCE(NEW.service, '') || ' ' || COALESCE(NEW.contract_ref, '') || ' ' || COALESCE(NEW.collab_notes, ''));
END;
CREATE TRIGGER search_suppliers_au AFTER UPDATE ON suppliers BEGIN
  DELETE FROM search_index WHERE type = 'supplier' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'supplier', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.name, ''), ''), COALESCE(NEW.name, '') || ' ' || COALESCE(NEW.service, '') || ' ' || COALESCE(NEW.contract_ref, '') || ' ' || COALESCE(NEW.collab_notes, ''));
END;
CREATE TRIGGER search_suppliers_ad AFTER DELETE ON suppliers BEGIN
  DELETE FROM search_index WHERE type = 'supplier' AND ref_id = OLD.id;
END;

-- delivery
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'delivery', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.acceptance_criteria, '') || ' ' || COALESCE(t.notes, '') FROM deliveries t;

CREATE TRIGGER search_deliveries_ai AFTER INSERT ON deliveries BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'delivery', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.acceptance_criteria, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_deliveries_au AFTER UPDATE ON deliveries BEGIN
  DELETE FROM search_index WHERE type = 'delivery' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'delivery', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.acceptance_criteria, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_deliveries_ad AFTER DELETE ON deliveries BEGIN
  DELETE FROM search_index WHERE type = 'delivery' AND ref_id = OLD.id;
END;

-- defect
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'defect', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.notes, '') FROM defects t;

CREATE TRIGGER search_defects_ai AFTER INSERT ON defects BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'defect', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_defects_au AFTER UPDATE ON defects BEGIN
  DELETE FROM search_index WHERE type = 'defect' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'defect', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_defects_ad AFTER DELETE ON defects BEGIN
  DELETE FROM search_index WHERE type = 'defect' AND ref_id = OLD.id;
END;

-- interface
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'interface', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.name, ''), ''), COALESCE(t.name, '') || ' ' || COALESCE(t.provider, '') || ' ' || COALESCE(t.consumer, '') || ' ' || COALESCE(t.purpose, '') || ' ' || COALESCE(t.protocol, '') || ' ' || COALESCE(t.security, '') || ' ' || COALESCE(t.privacy, '') || ' ' || COALESCE(t.contacts, '') || ' ' || COALESCE(t.notes, '') FROM interfaces t;

CREATE TRIGGER search_interfaces_ai AFTER INSERT ON interfaces BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'interface', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.name, ''), ''), COALESCE(NEW.name, '') || ' ' || COALESCE(NEW.provider, '') || ' ' || COALESCE(NEW.consumer, '') || ' ' || COALESCE(NEW.purpose, '') || ' ' || COALESCE(NEW.protocol, '') || ' ' || COALESCE(NEW.security, '') || ' ' || COALESCE(NEW.privacy, '') || ' ' || COALESCE(NEW.contacts, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_interfaces_au AFTER UPDATE ON interfaces BEGIN
  DELETE FROM search_index WHERE type = 'interface' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'interface', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.name, ''), ''), COALESCE(NEW.name, '') || ' ' || COALESCE(NEW.provider, '') || ' ' || COALESCE(NEW.consumer, '') || ' ' || COALESCE(NEW.purpose, '') || ' ' || COALESCE(NEW.protocol, '') || ' ' || COALESCE(NEW.security, '') || ' ' || COALESCE(NEW.privacy, '') || ' ' || COALESCE(NEW.contacts, '') || ' ' || COALESCE(NEW.notes, ''));
END;
CREATE TRIGGER search_interfaces_ad AFTER DELETE ON interfaces BEGIN
  DELETE FROM search_index WHERE type = 'interface' AND ref_id = OLD.id;
END;

-- interface_question
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'interface_question', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.question, ''), ''), COALESCE(t.question, '') || ' ' || COALESCE(t.answer, '') FROM interface_questions t;

CREATE TRIGGER search_interface_questions_ai AFTER INSERT ON interface_questions BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'interface_question', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.question, ''), ''), COALESCE(NEW.question, '') || ' ' || COALESCE(NEW.answer, ''));
END;
CREATE TRIGGER search_interface_questions_au AFTER UPDATE ON interface_questions BEGIN
  DELETE FROM search_index WHERE type = 'interface_question' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'interface_question', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.question, ''), ''), COALESCE(NEW.question, '') || ' ' || COALESCE(NEW.answer, ''));
END;
CREATE TRIGGER search_interface_questions_ad AFTER DELETE ON interface_questions BEGIN
  DELETE FROM search_index WHERE type = 'interface_question' AND ref_id = OLD.id;
END;

-- meeting
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'meeting', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.agenda, '') || ' ' || COALESCE(t.results, '') || ' ' || COALESCE(t.open_points, '') || ' ' || COALESCE(t.participants_text, '') || ' ' || COALESCE(t.distribution, '') FROM meetings t;

CREATE TRIGGER search_meetings_ai AFTER INSERT ON meetings BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'meeting', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.agenda, '') || ' ' || COALESCE(NEW.results, '') || ' ' || COALESCE(NEW.open_points, '') || ' ' || COALESCE(NEW.participants_text, '') || ' ' || COALESCE(NEW.distribution, ''));
END;
CREATE TRIGGER search_meetings_au AFTER UPDATE ON meetings BEGIN
  DELETE FROM search_index WHERE type = 'meeting' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'meeting', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.agenda, '') || ' ' || COALESCE(NEW.results, '') || ' ' || COALESCE(NEW.open_points, '') || ' ' || COALESCE(NEW.participants_text, '') || ' ' || COALESCE(NEW.distribution, ''));
END;
CREATE TRIGGER search_meetings_ad AFTER DELETE ON meetings BEGIN
  DELETE FROM search_index WHERE type = 'meeting' AND ref_id = OLD.id;
END;

-- diary_entry
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'diary_entry', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), '', COALESCE(t.body, '') || ' ' || COALESCE(t.achieved, '') || ' ' || COALESCE(t.missed, '') || ' ' || COALESCE(t.new_risks, '') || ' ' || COALESCE(t.decisions_note, '') || ' ' || COALESCE(t.next_week, '') FROM diary_entries t;

CREATE TRIGGER search_diary_entries_ai AFTER INSERT ON diary_entries BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'diary_entry', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), '', COALESCE(NEW.body, '') || ' ' || COALESCE(NEW.achieved, '') || ' ' || COALESCE(NEW.missed, '') || ' ' || COALESCE(NEW.new_risks, '') || ' ' || COALESCE(NEW.decisions_note, '') || ' ' || COALESCE(NEW.next_week, ''));
END;
CREATE TRIGGER search_diary_entries_au AFTER UPDATE ON diary_entries BEGIN
  DELETE FROM search_index WHERE type = 'diary_entry' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'diary_entry', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), '', COALESCE(NEW.body, '') || ' ' || COALESCE(NEW.achieved, '') || ' ' || COALESCE(NEW.missed, '') || ' ' || COALESCE(NEW.new_risks, '') || ' ' || COALESCE(NEW.decisions_note, '') || ' ' || COALESCE(NEW.next_week, ''));
END;
CREATE TRIGGER search_diary_entries_ad AFTER DELETE ON diary_entries BEGIN
  DELETE FROM search_index WHERE type = 'diary_entry' AND ref_id = OLD.id;
END;

-- acceptance
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'acceptance', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), '', COALESCE(t.basis, '') || ' ' || COALESCE(t.notes, '') || ' ' || COALESCE(t.reject_reason, '') || ' ' || COALESCE(t.participants, '') FROM acceptances t;

CREATE TRIGGER search_acceptances_ai AFTER INSERT ON acceptances BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'acceptance', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), '', COALESCE(NEW.basis, '') || ' ' || COALESCE(NEW.notes, '') || ' ' || COALESCE(NEW.reject_reason, '') || ' ' || COALESCE(NEW.participants, ''));
END;
CREATE TRIGGER search_acceptances_au AFTER UPDATE ON acceptances BEGIN
  DELETE FROM search_index WHERE type = 'acceptance' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'acceptance', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), '', COALESCE(NEW.basis, '') || ' ' || COALESCE(NEW.notes, '') || ' ' || COALESCE(NEW.reject_reason, '') || ' ' || COALESCE(NEW.participants, ''));
END;
CREATE TRIGGER search_acceptances_ad AFTER DELETE ON acceptances BEGIN
  DELETE FROM search_index WHERE type = 'acceptance' AND ref_id = OLD.id;
END;

-- lesson
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'lesson', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.what_happened, '') || ' ' || COALESCE(t.went_well, '') || ' ' || COALESCE(t.went_bad, '') || ' ' || COALESCE(t.cause, '') || ' ' || COALESCE(t.learned, '') || ' ' || COALESCE(t.recommendation, '') || ' ' || COALESCE(t.next_steps, '') FROM lessons t;

CREATE TRIGGER search_lessons_ai AFTER INSERT ON lessons BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'lesson', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.what_happened, '') || ' ' || COALESCE(NEW.went_well, '') || ' ' || COALESCE(NEW.went_bad, '') || ' ' || COALESCE(NEW.cause, '') || ' ' || COALESCE(NEW.learned, '') || ' ' || COALESCE(NEW.recommendation, '') || ' ' || COALESCE(NEW.next_steps, ''));
END;
CREATE TRIGGER search_lessons_au AFTER UPDATE ON lessons BEGIN
  DELETE FROM search_index WHERE type = 'lesson' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'lesson', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.what_happened, '') || ' ' || COALESCE(NEW.went_well, '') || ' ' || COALESCE(NEW.went_bad, '') || ' ' || COALESCE(NEW.cause, '') || ' ' || COALESCE(NEW.learned, '') || ' ' || COALESCE(NEW.recommendation, '') || ' ' || COALESCE(NEW.next_steps, ''));
END;
CREATE TRIGGER search_lessons_ad AFTER DELETE ON lessons BEGIN
  DELETE FROM search_index WHERE type = 'lesson' AND ref_id = OLD.id;
END;

-- comm_event
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'comm_event', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.purpose, '') || ' ' || COALESCE(t.participants, '') FROM comm_events t;

CREATE TRIGGER search_comm_events_ai AFTER INSERT ON comm_events BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'comm_event', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.purpose, '') || ' ' || COALESCE(NEW.participants, ''));
END;
CREATE TRIGGER search_comm_events_au AFTER UPDATE ON comm_events BEGIN
  DELETE FROM search_index WHERE type = 'comm_event' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'comm_event', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.purpose, '') || ' ' || COALESCE(NEW.participants, ''));
END;
CREATE TRIGGER search_comm_events_ad AFTER DELETE ON comm_events BEGIN
  DELETE FROM search_index WHERE type = 'comm_event' AND ref_id = OLD.id;
END;

-- comm_report
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'comm_report', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.title, '') || ' ' || COALESCE(t.recipients, '') || ' ' || COALESCE(t.template, '') FROM comm_reports t;

CREATE TRIGGER search_comm_reports_ai AFTER INSERT ON comm_reports BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'comm_report', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.recipients, '') || ' ' || COALESCE(NEW.template, ''));
END;
CREATE TRIGGER search_comm_reports_au AFTER UPDATE ON comm_reports BEGIN
  DELETE FROM search_index WHERE type = 'comm_report' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'comm_report', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.recipients, '') || ' ' || COALESCE(NEW.template, ''));
END;
CREATE TRIGGER search_comm_reports_ad AFTER DELETE ON comm_reports BEGIN
  DELETE FROM search_index WHERE type = 'comm_report' AND ref_id = OLD.id;
END;

-- glossary_term
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'glossary_term', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.term, ''), ''), COALESCE(t.term, '') || ' ' || COALESCE(t.definition, '') || ' ' || COALESCE(t.remark, '') FROM glossary t;

CREATE TRIGGER search_glossary_ai AFTER INSERT ON glossary BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'glossary_term', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.term, ''), ''), COALESCE(NEW.term, '') || ' ' || COALESCE(NEW.definition, '') || ' ' || COALESCE(NEW.remark, ''));
END;
CREATE TRIGGER search_glossary_au AFTER UPDATE ON glossary BEGIN
  DELETE FROM search_index WHERE type = 'glossary_term' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'glossary_term', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.term, ''), ''), COALESCE(NEW.term, '') || ' ' || COALESCE(NEW.definition, '') || ' ' || COALESCE(NEW.remark, ''));
END;
CREATE TRIGGER search_glossary_ad AFTER DELETE ON glossary BEGIN
  DELETE FROM search_index WHERE type = 'glossary_term' AND ref_id = OLD.id;
END;

-- status_report
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'status_report', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(t.code, ''), COALESCE(NULLIF(t.title, ''), ''), COALESCE(t.summary, '') || ' ' || COALESCE(t.achieved, '') || ' ' || COALESCE(t.planned, '') || ' ' || COALESCE(t.other, '') FROM status_reports t;

CREATE TRIGGER search_status_reports_ai AFTER INSERT ON status_reports BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'status_report', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.summary, '') || ' ' || COALESCE(NEW.achieved, '') || ' ' || COALESCE(NEW.planned, '') || ' ' || COALESCE(NEW.other, ''));
END;
CREATE TRIGGER search_status_reports_au AFTER UPDATE ON status_reports BEGIN
  DELETE FROM search_index WHERE type = 'status_report' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'status_report', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, COALESCE(NEW.code, ''), COALESCE(NULLIF(NEW.title, ''), ''), COALESCE(NEW.summary, '') || ' ' || COALESCE(NEW.achieved, '') || ' ' || COALESCE(NEW.planned, '') || ' ' || COALESCE(NEW.other, ''));
END;
CREATE TRIGGER search_status_reports_ad AFTER DELETE ON status_reports BEGIN
  DELETE FROM search_index WHERE type = 'status_report' AND ref_id = OLD.id;
END;

-- heads_up
INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body)
SELECT t.project_id, 'heads_up', t.id, CASE WHEN t.archived_at IS NULL THEN 0 ELSE 1 END, '', '', COALESCE(t.text, '') FROM heads_up t;

CREATE TRIGGER search_heads_up_ai AFTER INSERT ON heads_up BEGIN
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'heads_up', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, '', '', COALESCE(NEW.text, ''));
END;
CREATE TRIGGER search_heads_up_au AFTER UPDATE ON heads_up BEGIN
  DELETE FROM search_index WHERE type = 'heads_up' AND ref_id = OLD.id;
  INSERT INTO search_index (project_id, type, ref_id, archived, code, title, body) VALUES (NEW.project_id, 'heads_up', NEW.id, CASE WHEN NEW.archived_at IS NULL THEN 0 ELSE 1 END, '', '', COALESCE(NEW.text, ''));
END;
CREATE TRIGGER search_heads_up_ad AFTER DELETE ON heads_up BEGIN
  DELETE FROM search_index WHERE type = 'heads_up' AND ref_id = OLD.id;
END;

