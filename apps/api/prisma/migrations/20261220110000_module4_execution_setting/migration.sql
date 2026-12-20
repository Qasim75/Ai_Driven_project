-- Module 4: "execution.enabled" was a locked placeholder (false) in Modules 1-3. It is now a real admin
-- kill switch, so it starts enabled. Admins can turn code execution off from Platform settings.
UPDATE "platform_settings"
SET "value" = 'true'::jsonb, "description" = 'Code execution (Run and Submit). Turn off to stop accepting new runs and submissions.'
WHERE "key" = 'execution.enabled';
