/** The exercises of a Hevy file that the library does not have, each with a search to choose what it is. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import type { AppDb } from '@/db';
import { radius, spacing, useTheme } from '@/lib/theme';
import { Text, TextInput } from '@/lib/ui';
import { searchExercises } from '@/modules/exercises';

import { linkableExercises } from './plan';
import type { ExerciseLinks, HevyFile } from './types';

const MAX_HITS = 8;

/** «Bench Press (Barbell)» → «Bench Press», so the first search also finds other equipment. */
const firstQuery = (title: string) => title.replace(/\([^)]*\)/g, ' ').trim();

interface Props {
  db: AppDb;
  userId: string;
  file: HevyFile;
  titles: string[];
  links: ExerciseLinks;
  onLink: (title: string, exerciseId: string) => void;
}

export function ExerciseLinkList({ db, userId, file, titles, links, onLink }: Props) {
  const { t } = useTranslation('hevyImport');
  const { colors } = useTheme();
  const [open, setOpen] = useState<{ title: string; query: string } | null>(null);
  const linkable = useMemo(() => linkableExercises(db, userId, file), [db, userId, file]);
  if (titles.length === 0) return null;

  const search = (title: string, query: string) => {
    const names = linkable(title);
    return searchExercises(db, { query })
      .filter((e) => names.has(e.id))
      .slice(0, MAX_HITS);
  };
  /** The name from the file, or an empty search when that name finds nothing to choose from. */
  const startQuery = (title: string) => {
    const query = firstQuery(title);
    return search(title, query).length > 0 ? query : '';
  };
  const hits = open ? search(open.title, open.query) : [];

  return (
    <View style={styles.list}>
      <Text style={[styles.intro, { color: colors.text }]}>{t('link.title')}</Text>
      {titles.map((title) => {
        const chosen = links.get(title);
        const isOpen = open?.title === title;
        return (
          <View key={title} style={[styles.item, { borderColor: colors.border }]}>
            <Text style={[styles.name, { color: colors.text }]}>{title}</Text>
            {chosen ? <Text style={{ color: colors.textMuted }}>{t('link.linked', { name: linkable(title).get(chosen) })}</Text> : null}
            <Pressable
              style={[styles.button, { backgroundColor: colors.neutral }]}
              onPress={() => setOpen(isOpen ? null : { title, query: startQuery(title) })}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel={`${t(chosen ? 'link.change' : 'link.choose')}: ${title}`}
            >
              <Text style={[styles.buttonText, { color: colors.text }]}>{t(chosen ? 'link.change' : 'link.choose')}</Text>
            </Pressable>
            {isOpen ? (
              <>
                <TextInput
                  style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                  value={open.query}
                  onChangeText={(query) => setOpen({ title, query })}
                  placeholder={t('link.search')}
                  placeholderTextColor={colors.textMuted}
                  accessibilityLabel={t('link.search')}
                  autoCorrect={false}
                />
                {hits.length === 0 ? <Text style={{ color: colors.textMuted }}>{t('link.none')}</Text> : null}
                {hits.map((e) => (
                  <Pressable
                    key={e.id}
                    style={[styles.button, { backgroundColor: colors.primarySoft }]}
                    onPress={() => {
                      onLink(title, e.id);
                      setOpen(null);
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.buttonText, { color: colors.primary }]}>{e.name}</Text>
                  </Pressable>
                ))}
              </>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  intro: { lineHeight: 21 },
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.card, gap: 8 },
  name: { fontWeight: '700' },
  button: { minHeight: 44, borderRadius: radius.md, paddingHorizontal: 12, justifyContent: 'center' },
  buttonText: { fontWeight: '700' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 },
});
