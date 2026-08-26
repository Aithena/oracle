-- Pre-score (0–100) and the rule that produced it. Articles stay even when not AI-eligible.

ALTER TABLE articles ADD COLUMN pre_score REAL;
ALTER TABLE articles ADD COLUMN filter_reason TEXT;
