import { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import cronstrue from 'cronstrue';
import { api, type AutomationType } from './api';
import { PromptEditor } from './PromptEditor';
import { StringListField } from './StringListField';

const TYPES: AutomationType[] = ['schedule', 'trigger', 'mention-trigger'];
const MODELS = ['', 'sonnet', 'opus', 'haiku'];

const CRON_PRESETS = [
  { label: 'Every 15 min', expr: '*/15 * * * *' },
  { label: 'Hourly', expr: '0 * * * *' },
  { label: 'Daily 9am', expr: '0 9 * * *' },
  { label: 'Weekdays 9am', expr: '0 9 * * 1-5' },
  { label: 'Mondays 9am', expr: '0 9 * * 1' },
  { label: '1st of month', expr: '0 9 1 * *' },
];

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

type FormValues = Record<string, unknown>;

function defaultsFor(type: AutomationType): FormValues {
  if (type === 'schedule')
    return {
      name: '',
      enabled: true,
      cron: '',
      channel: '',
      timezone: 'Australia/Sydney',
      model: '',
      cwd: '',
      catchup: false,
      silent: false,
      prompt: '',
    };
  if (type === 'trigger')
    return {
      name: '',
      enabled: true,
      patterns: [],
      channels: [],
      require_mention: false,
      cooldown: 300,
      model: '',
      prompt: '',
    };
  return {
    name: '',
    enabled: true,
    user: '',
    target_channel: '',
    react_with: '',
    include_thread_replies: true,
    dedup_per_thread: true,
    source_channels: [],
    model: '',
    prompt: '',
  };
}

/** Drop empty-string / undefined optional fields so the YAML stays clean. */
function compact(values: FormValues): FormValues {
  const out: FormValues = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === '' || v === undefined || v === null) continue;
    if (typeof v === 'number' && Number.isNaN(v)) continue;
    out[k] = v;
  }
  return out;
}

const TITLES: Record<AutomationType, string> = {
  schedule: 'schedule',
  trigger: 'trigger',
  'mention-trigger': 'mention trigger',
};

/** Live human-readable cron preview; turns red on an unparseable expression. */
function CronHint({ expr }: { expr: string }) {
  const trimmed = (expr ?? '').trim();
  if (!trimmed) return <span className="field-hint">5 fields: min hour day month weekday</span>;
  try {
    return <span className="field-hint">{cronstrue.toString(trimmed, { verbose: false })}</span>;
  } catch {
    return <span className="field-hint error">Invalid cron expression</span>;
  }
}

/** Small info badge that shows `text` as a native tooltip on hover/focus. */
function InfoIcon({ text }: { text: string }) {
  return (
    <span className="info" title={text} tabIndex={0} aria-label={text}>
      i
    </span>
  );
}

/** A labelled on/off switch backed by a react-hook-form `register(...)` result. */
function Switch({
  label,
  registration,
  hint,
}: {
  label: string;
  registration: ReturnType<ReturnType<typeof useForm>['register']>;
  hint?: string;
}) {
  return (
    <label className="switch">
      <input type="checkbox" {...registration} />
      <span className="track">
        <span className="thumb" />
      </span>
      <span className="switch-label">{label}</span>
      {hint && <InfoIcon text={hint} />}
    </label>
  );
}

export function AutomationForm() {
  const params = useParams<{ type: string; name?: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const name = params.name;
  const editing = Boolean(name);
  const t = (params.type ?? 'schedule') as AutomationType;
  const validType = TYPES.includes(t);

  const close = () => navigate('/automations');

  const channels = useQuery({ queryKey: ['channels'], queryFn: api.channels });
  const existing = useQuery({
    queryKey: ['automation', t, name],
    queryFn: () => api.getAutomation(t, name as string),
    enabled: editing && validType,
  });

  const { register, handleSubmit, control, reset, watch, setValue, getValues, formState } =
    useForm<FormValues>({
      defaultValues: defaultsFor(validType ? t : 'schedule'),
    });

  useEffect(() => {
    if (editing && existing.data) reset(existing.data as unknown as FormValues);
  }, [editing, existing.data, reset]);

  // Normalise a stored channel ID to its `#name` once the channel list loads,
  // so the dropdown shows a readable name and never surfaces raw IDs.
  useEffect(() => {
    const list = channels.data?.channels;
    if (!list) return;
    for (const f of ['channel', 'target_channel'] as const) {
      const v = getValues(f) as string | undefined;
      if (!v) continue;
      const byId = list.find((c) => c.id === v);
      if (byId) setValue(f, `#${byId.name}`, { shouldDirty: false });
    }
  }, [channels.data, existing.data, getValues, setValue]);

  const save = useMutation({
    mutationFn: (values: FormValues) =>
      editing
        ? api.updateAutomation(t, name as string, compact(values))
        : api.createAutomation(t, compact(values)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automations'] });
      close();
    },
  });

  const del = useMutation({
    mutationFn: () => api.deleteAutomation(t, name as string),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automations'] });
      close();
    },
  });

  const channelOptions = channels.data?.channels ?? [];
  const defaultModel = channels.data?.defaultModel ?? '';
  const ChannelSelect = ({ field }: { field: string }) => {
    const current = (watch(field) as string) ?? '';
    // An unresolved value (e.g. an ID for a channel the bot can't see) is kept as
    // a fallback option so editing never silently drops it.
    const known = channelOptions.some((c) => `#${c.name}` === current);
    return (
      <select {...register(field, { required: true })}>
        <option value="">— select channel —</option>
        {current && !known && <option value={current}>{current}</option>}
        {channelOptions.map((c) => (
          <option key={c.id} value={`#${c.name}`}>
            #{c.name}
          </option>
        ))}
      </select>
    );
  };

  const title = editing ? `Edit ${name}` : `New ${TITLES[validType ? t : 'schedule']}`;

  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title">{title}</div>
          <div className="head-actions">
            {validType && <Switch label="Enabled" registration={register('enabled')} />}
            <button className="modal-close" onClick={close} aria-label="Close" type="button">
              ×
            </button>
          </div>
        </div>

        {!validType ? (
          <div className="modal-body">
            <p className="error">Unknown type: {params.type}</p>
          </div>
        ) : (
          <form className="auto-form" onSubmit={handleSubmit((v) => save.mutate(v))}>
            <div className="modal-body">
              {save.error && <p className="error">{(save.error as Error).message}</p>}

              <div className="form-grid">
                <label>
                  Name
                  <input {...register('name', { required: true })} autoFocus />
                </label>
                <label>
                  Model
                  <select {...register('model')}>
                    {MODELS.map((m) => (
                      <option key={m || 'default'} value={m}>
                        {m ? cap(m) : `${cap(defaultModel) || 'Default'} (default)`}
                      </option>
                    ))}
                  </select>
                </label>

                {t === 'schedule' && (
                  <>
                    <label>
                      Cron
                      <input {...register('cron', { required: true })} placeholder="45 9 * * 1" />
                      <CronHint expr={watch('cron') as string} />
                      <div className="cron-presets">
                        {CRON_PRESETS.map((p) => (
                          <button
                            key={p.expr}
                            type="button"
                            className="chip"
                            onClick={() =>
                              setValue('cron', p.expr, { shouldDirty: true, shouldValidate: true })
                            }
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </label>
                    <label>
                      Channel
                      <ChannelSelect field="channel" />
                    </label>
                    <label>
                      Timezone
                      <input {...register('timezone')} />
                    </label>
                    <label>
                      cwd
                      <input {...register('cwd')} placeholder="working directory (optional)" />
                    </label>
                    <div className="checks span2">
                      <Switch
                        label="Catchup"
                        registration={register('catchup')}
                        hint="If the bot was offline at the scheduled time, run once on startup to backfill the single most recent missed run."
                      />
                      <Switch
                        label="Silent"
                        registration={register('silent')}
                        hint="Don't auto-post the result to the channel. The prompt itself handles any output (e.g. via a script or 'custie slack post')."
                      />
                    </div>
                  </>
                )}

                {t === 'trigger' && (
                  <>
                    <label>
                      Patterns
                      <Controller
                        name="patterns"
                        control={control}
                        render={({ field }) => (
                          <StringListField
                            value={field.value as string[]}
                            onChange={field.onChange}
                            placeholder="comma-separated; * = all"
                          />
                        )}
                      />
                    </label>
                    <label>
                      Channels
                      <Controller
                        name="channels"
                        control={control}
                        render={({ field }) => (
                          <StringListField
                            value={field.value as string[]}
                            onChange={field.onChange}
                            placeholder="comma-separated; * = all"
                          />
                        )}
                      />
                    </label>
                    <label>
                      Cooldown (s)
                      <input
                        type="number"
                        {...register('cooldown', { valueAsNumber: true, min: 0 })}
                      />
                    </label>
                    <div className="checks">
                      <Switch
                        label="Require mention"
                        registration={register('require_mention')}
                        hint="Only fire when the bot is @-mentioned, even if the message matches a pattern."
                      />
                    </div>
                  </>
                )}

                {t === 'mention-trigger' && (
                  <>
                    <label>
                      User
                      <input {...register('user', { required: true })} placeholder="owner or U…" />
                    </label>
                    <label>
                      Target channel
                      <ChannelSelect field="target_channel" />
                    </label>
                    <label>
                      React with
                      <input {...register('react_with')} placeholder="emoji, no colon" />
                    </label>
                    <label>
                      Source channels
                      <Controller
                        name="source_channels"
                        control={control}
                        render={({ field }) => (
                          <StringListField
                            value={(field.value as string[]) ?? []}
                            onChange={field.onChange}
                            placeholder="empty = everywhere"
                          />
                        )}
                      />
                    </label>
                    <div className="checks span2">
                      <Switch
                        label="Include thread replies"
                        registration={register('include_thread_replies')}
                        hint="Also fire on mentions inside thread replies, not just top-level messages."
                      />
                      <Switch
                        label="Dedup per thread"
                        registration={register('dedup_per_thread')}
                        hint="Only forward one summary per thread, even if the user is mentioned multiple times."
                      />
                    </div>
                  </>
                )}

                <label className="span2">
                  Prompt
                  <Controller
                    name="prompt"
                    control={control}
                    rules={{ required: true }}
                    render={({ field }) => (
                      <PromptEditor value={(field.value as string) ?? ''} onChange={field.onChange} />
                    )}
                  />
                </label>
              </div>
            </div>

            <div className="modal-foot">
              {editing && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    if (confirm(`Delete "${name}"?`)) del.mutate();
                  }}
                >
                  Delete
                </button>
              )}
              <div className="spacer" />
              <button type="button" className="ghost" onClick={close}>
                Cancel
              </button>
              <button
                type="submit"
                className="primary"
                disabled={save.isPending || !formState.isDirty}
              >
                {editing ? 'Save' : 'Create'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
