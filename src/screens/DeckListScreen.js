import React, { useState, useEffect, useContext, useMemo } from 'react';
import { View, Text, TouchableOpacity, FlatList, Modal, ScrollView, TextInput, Share, Alert, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import * as Speech from 'expo-speech';

import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useNavigation } from '@react-navigation/native';
import { eq, like, asc, sql, inArray } from 'drizzle-orm';
import db from '../../db';
import { sets, cards } from '../../db/schema';
import CreateDeckModal from '../components/CreateDeckModal';
import MenuScreen from '../components/MenuScreen';
import { AppContext } from '../context/AppContext';
import { getDomainColor, getTheme } from '../theme/theme';
import { tempImportText } from '../temp_import';
import { buildCycleCards } from '../../dbServices.drizzle';
import { useCicloConfigStore } from '../store/useCicloConfigStore';

const SUPPORTED_LANGUAGES = [
  { code: 'pt-BR', name: 'Português', icon: '🇧🇷' },
  { code: 'en-US', name: 'Inglês (EUA)', icon: '🇺🇸' },
  { code: 'en-GB', name: 'Inglês (Reino Unido)', icon: '🇬🇧' },
  { code: 'es-ES', name: 'Espanhol', icon: '🇪🇸' },
  { code: 'fr-FR', name: 'Francês', icon: '🇫🇷' },
  { code: 'de-DE', name: 'Alemão', icon: '🇩🇪' },
  { code: 'it-IT', name: 'Italiano', icon: '🇮🇹' },
  { code: 'ja-JP', name: 'Japonês', icon: '🇯🇵' },
  { code: 'zh-CN', name: 'Chinês', icon: '🇨🇳' },
  { code: 'ru-RU', name: 'Russo', icon: '🇷🇺' },
  { code: 'ko-KR', name: 'Coreano', icon: '🇰🇷' },
];

const genId = () => `${Date.now()}-${Math.floor(Math.random() * 100000)}`;

const flashcardSchema = z.array(
  z.object({
    front: z.string({
      required_error: "O campo 'front' (frente) é obrigatório.",
      invalid_type_error: "O campo 'front' deve ser uma string de texto."
    }).min(1, "A frente do cartão ('front') não pode ser vazia."),
    back: z.string({
      required_error: "O campo 'back' (verso) é obrigatório.",
      invalid_type_error: "O campo 'back' deve ser uma string de texto."
    }).min(1, "O verso do cartão ('back') não pode ser vazio.")
  })
);

const SORT_MODES = [
  { key: 'alphabetical', label: 'Alfabética' },
  { key: 'atrasados', label: 'Atrasados' },
  { key: 'prioridade', label: 'Prioridade' },
  { key: 'erros', label: 'Mais erros' },
];
const DeckItem = ({ deck, stats, isTarget, setMenuAtivo }) => {
  const { theme } = useContext(AppContext);
  const navigation = useNavigation();

  const totalCards = stats?.total || 0;
  const progress = totalCards > 0 ? Math.min((stats.memorized / totalCards) * 100, 100) : 0;
  const roundedProgress = Math.round(progress);
  const domainColor = getDomainColor(progress, theme);

  let statusText = 'Novo';
  if (roundedProgress >= 100) statusText = 'Dominado';
  else if (roundedProgress >= 70) statusText = 'Avançado';
  else if (roundedProgress >= 30) statusText = 'Em progresso';
  else if (totalCards > 0) statusText = 'Iniciante';

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={() => navigation.navigate('DeckDetails', { deckId: deck.id })}
      style={{
          backgroundColor: theme.surface,
        borderRadius: 12,
        padding: 14,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: isTarget ? theme.accent : theme.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 12 }}>
          <View style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            backgroundColor: isTarget ? theme.accentSoft : (theme.cardBtnBg || theme.border + '33'),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Ionicons name="albums-outline" size={22} color={isTarget ? theme.accent : theme.textPrimary} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary, flexShrink: 1 }}>
                {deck.title}
              </Text>
              {isTarget ? (
                <View style={{ backgroundColor: theme.accent, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: '#fff' }}>HOJE</Text>
                </View>
              ) : null}
            </View>
            {deck.description ? (
              <Text numberOfLines={1} style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                {deck.description}
              </Text>
            ) : null}
          </View>
        </View>

        <TouchableOpacity
          onPress={() => setMenuAtivo(deck.id)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8 }}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={theme.textSecondary} />
        </TouchableOpacity>
      </View>

      <View style={{ marginTop: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="copy-outline" size={13} color={theme.textSecondary} />
              <Text style={{ fontSize: 13, color: theme.textSecondary, fontWeight: '600' }}>
                {totalCards} {totalCards === 1 ? 'cartão' : 'cartões'}
              </Text>
            </View>

            {(deck.priority ?? 0) > 0 ? (
              <View style={{ backgroundColor: theme.warning + '22', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                <Text style={{ fontSize: 11, color: theme.warning, fontWeight: '700' }}>
                  P{deck.priority}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: domainColor }}>
              {statusText}
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '700', color: domainColor, fontVariant: ['tabular-nums'] }}>
              {roundedProgress}%
            </Text>
          </View>
        </View>

        <View style={{ height: 5, backgroundColor: theme.border, borderRadius: 3, overflow: 'hidden' }}>
          <View
            style={{
              height: '100%',
              width: `${roundedProgress}%`,
              backgroundColor: domainColor,
              borderRadius: 3,
            }}
          />
        </View>
      </View>
    </TouchableOpacity>
  );
};

function DeckListScreen({ decks = [], totalCardsCount = 0, deckStats = [] }) {
  const { theme, styles, cardsReviewedToday, dailyGoal, targetReviewDecks, themeName, setAppTheme, isDark, setIsDark, preferredVoices, handleSetPreferredVoice, autoPlayAudio, handleSetAutoPlayAudio, cardFontSize, updateSettings, showStopwatch, setShowStopwatch, defaultIconSize, handleSetDefaultIconSize, defaultIconOffset, handleSetDefaultIconOffset } = useContext(AppContext);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();

  const [menuAtivo, setMenuAtivo] = useState(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [textSizeModalVisible, setTextSizeModalVisible] = useState(false);
  const [iconSizeModalVisible, setIconSizeModalVisible] = useState(false);
  const [tempTextSize, setTempTextSize] = useState(24);
  const [tempIconSize, setTempIconSize] = useState(defaultIconSize || 80);
  const [tempIconOffset, setTempIconOffset] = useState(defaultIconOffset || 0);
  const [isSearching, setIsSearching] = useState(false);
  const [cardSearchQuery, setCardSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState('alphabetical');
  const [sortMenuVisible, setSortMenuVisible] = useState(false);
  const [helpModalVisible, setHelpModalVisible] = useState(false);
  const [stopwatchModalVisible, setStopwatchModalVisible] = useState(false);

  useEffect(() => {
    setTempIconSize(defaultIconSize || 80);
  }, [defaultIconSize]);

  useEffect(() => {
    setTempIconOffset(defaultIconOffset || 0);
  }, [defaultIconOffset]);

  const [actionDeckId, setActionDeckId] = useState(null);
  const [editModal, setEditModal] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editFrontLang, setEditFrontLang] = useState('');
  const [editBackLang, setEditBackLang] = useState('');

  const [cardModal, setCardModal] = useState(false);
  const [cardFront, setCardFront] = useState('');
  const [cardBack, setCardBack] = useState('');
  const [cardTag, setCardTag] = useState('');

  const [deckModal, setDeckModal] = useState(false);

  const [dailyGoalMenuVisible, setDailyGoalMenuVisible] = useState(false);
  const [langPickerVisible, setLangPickerVisible] = useState(false);
  const [langPickerTarget, setLangPickerTarget] = useState('');
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importText, setImportText] = useState('');
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportFileName, setExportFileName] = useState('');
  const [exportActionDeckId, setExportActionDeckId] = useState(null);
  const [exportFormat, setExportFormat] = useState('json');
  const [wifiModalVisible, setWifiModalVisible] = useState(false);
  const [wifiHost, setWifiHost] = useState('10.0.2.2:3000');
  const [wifiSyncLoading, setWifiSyncLoading] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('@wifi_sync_host')
      .then((savedHost) => {
        if (savedHost && savedHost.trim()) setWifiHost(savedHost.trim());
      })
      .catch(() => {});
  }, []);

  const [voicesConfigModalVisible, setVoicesConfigModalVisible] = useState(false);
  const [voiceSelectionModalVisible, setVoiceSelectionModalVisible] = useState(false);
  const [selectedLang, setSelectedLang] = useState('pt-BR');
  const [availableVoices, setAvailableVoices] = useState([]);
  const [duplicateModalVisible, setDuplicateModalVisible] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState([]);

  const handleDeleteDuplicate = async (cardId) => {
    Alert.alert(
      'Excluir Duplicata',
      'Tem certeza que deseja excluir este cartão duplicado?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Excluir', 
          style: 'destructive',
          onPress: async () => {
            try {
              await db.delete(cards).where(eq(cards.id, cardId));
              setDuplicateGroups(prevGroups => {
                const newGroups = prevGroups.map(group => ({
                  ...group,
                  cards: group.cards.filter(c => c.id !== cardId)
                })).filter(group => group.cards.length > 1);
                
                if (newGroups.length === 0) {
                  setDuplicateModalVisible(false);
                }
                return newGroups;
              });
            } catch (err) {
              console.error('Erro ao excluir duplicata:', err);
              Alert.alert('Erro', 'Não foi possível excluir o cartão.');
            }
          }
        }
      ]
    );
  };

  useEffect(() => {
    Speech.getAvailableVoicesAsync()
      .then(setAvailableVoices)
      .catch(() => console.log('TTS não disponível neste dispositivo'));
  }, []);

  const getVoiceEmoji = (name = '') => {
    const n = name.toLowerCase();
    if (n.includes('female') || n.includes('woman') || n.includes('girl') || n.includes('zira') || n.includes('maria') || n.includes('luciana') || n.includes('helena') || n.includes('vitoria') || n.includes('siri female') || n.includes('femenino') || n.includes('femenina')) return '👩';
    if (n.includes('male') || n.includes('man') || n.includes('boy') || n.includes('david') || n.includes('daniel') || n.includes('thiago') || n.includes('siri male') || n.includes('masculino')) return '👨';
    return '🗣️';
  };

  const openLangPicker = (target) => {
    setLangPickerTarget(target);
    setLangPickerVisible(true);
  };

  const selectLanguage = (code) => {
    if (langPickerTarget === 'editFront') setEditFrontLang(code);
    else if (langPickerTarget === 'editBack') setEditBackLang(code);
    else if (langPickerTarget === 'voiceConfig') setSelectedLang(code);
    setLangPickerVisible(false);
  };

  const normalizeText = (text = '') => {
    return String(text)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };

  const handleFindDuplicateCards = async () => {
    try {
      const allCards = await db.select({ id: cards.id, set_id: cards.set_id, front: cards.front, back: cards.back }).from(cards).all();
      const deckTitleMap = new Map(decks.map((deck) => [deck.id, deck.title]));
      const groupsMap = new Map();

      allCards.forEach((card) => {
        const key = normalizeText(card.front);
        if (!key) return;
        const entry = { ...card, deckTitle: deckTitleMap.get(card.set_id) || 'Sem conjunto' };
        const existing = groupsMap.get(key) || [];
        existing.push(entry);
        groupsMap.set(key, existing);
      });

      const groups = [];
      for (const [front, cardsList] of groupsMap.entries()) {
        if (cardsList.length > 1) {
          groups.push({ front, cards: cardsList });
        }
      }

      setDuplicateGroups(groups);
      setDuplicateModalVisible(true);
    } catch (error) {
      console.error('Erro ao verificar duplicatas:', error);
      Alert.alert('Erro', 'Não foi possível verificar duplicatas.');
    }
  };

  const renderLangDisplay = (code) => {
    const lang = SUPPORTED_LANGUAGES.find(l => l.code === code);
    if (lang) return `${lang.icon}  ${lang.name} (${code})`;
    return code || 'Selecionar Idioma';
  };

  const [cardSearchResults, setCardSearchResults] = useState([]);

  useEffect(() => {
    const fetchCards = async () => {
      const queryText = cardSearchQuery.trim();
      if (queryText.length <= 2) {
        setCardSearchResults([]);
        return;
      }
      try {
        const results = await db.select().from(cards).where(like(cards.front, `%${queryText}%`)).all();
        setCardSearchResults(results);
      } catch (error) {
        console.error('Erro na busca de cartões:', error);
        setCardSearchResults([]);
      }
    };
    fetchCards();
  }, [cardSearchQuery]);

  const processarDeckDeFlashcards = async (texto) => {
    try {
      console.log('=== PROCESSANDO FLASHCARDS ===');
      console.log('Tamanho do texto:', texto.length);

      const normalized = texto
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/\\r\\n/g, '\n')
        .replace(/\\r/g, '\n')
        .replace(/\t/g, ' ')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/\u00A0/g, ' ')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .normalize('NFC');

      const lines = normalized.split('\n');
      let title = 'Conjunto Importado';
      let description = '';
      const parsedCards = [];
      let currentCard = null;
      let currentField = null;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.length === 0) continue;

        const upperLine = line.toUpperCase();
        // Corrige a regex para remover os acentos corretamente (sem escape duplo)
        const safeMatchLine = upperLine.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

        if (safeMatchLine.startsWith('#CONJUNTO:')) {
          title = line.substring(10).trim();
        } else if (safeMatchLine.startsWith('#DESCRICAO:') || safeMatchLine.startsWith('#DESCRIÇÃO:')) {
          description = line.substring(11).trim();
        } else if (safeMatchLine === '#CARTAO') {
          // Quando encontrar #CARTÃO, finaliza o cartão atual se for válido
          if (currentCard && currentCard.frente && currentCard.verso) {
            parsedCards.push(currentCard);
          }
          currentCard = { frente: '', verso: '', tag: '' };
          currentField = null;
        } else if (safeMatchLine.startsWith('FRENTE:')) {
          if (!currentCard || currentCard.frente) {
            if (currentCard && currentCard.frente && currentCard.verso) {
              parsedCards.push(currentCard);
            }
            currentCard = { frente: '', verso: '', tag: '' };
          }
          const contentMatch = line.match(/^FRENTE:\s*(.*)$/i);
          currentCard.frente = contentMatch ? contentMatch[1].trim() : line.substring(7).trim();
          currentField = 'frente';
        } else if (safeMatchLine.startsWith('VERSO:')) {
          if (!currentCard) currentCard = { frente: '', verso: '', tag: '' };
          const contentMatch = line.match(/^VERSO:\s*(.*)$/i);
          currentCard.verso = contentMatch ? contentMatch[1].trim() : line.substring(6).trim();
          currentField = 'verso';
        } else if (safeMatchLine.startsWith('TAG:')) {
          if (!currentCard) currentCard = { frente: '', verso: '', tag: '' };
          const contentMatch = line.match(/^TAG:\s*(.*)$/i);
          currentCard.tag = contentMatch ? contentMatch[1].trim() : line.substring(4).trim();
          currentField = 'tag';
        } else if (currentCard && currentField) {
          // Concatena quebra de linha literal
          currentCard[currentField] += '\n' + line;
        }
      }

      if (currentCard && currentCard.frente && currentCard.verso) {
        parsedCards.push(currentCard);
      }

      console.log('Cartões válidos encontrados:', parsedCards.length);
      console.log('Título:', title);

      if (parsedCards.length === 0) {
        Alert.alert(
          'Erro de Formatação',
          'Nenhum cartão válido foi encontrado.\n\nCausa: O texto não segue o padrão exigido.\n\nExemplo esperado:\n#CARTÃO\nFRENTE: sua pergunta\nVERSO: sua resposta'
        );
        return;
      }

      const newDeckId = genId();
      await db.insert(sets).values({
        id: newDeckId,
        title: title,
        description: description,
        frontLanguage: 'pt-BR',
        backLanguage: 'en-US',
      }).returning();

      for (const c of parsedCards) {
        await db.insert(cards).values({
          id: genId(),
          set_id: newDeckId,
          front: c.frente.trim(),
          back: c.verso.trim(),
          next_review_date: Date.now(),
          ease_factor: 250,
          difficultyStatus: 'new',
          tag: c.tag ? c.tag.trim() : null
        }).returning();
      }

      Alert.alert('Sucesso', `Conjunto '${title}' criado com ${parsedCards.length} cartões!`);
    } catch (error) {
      console.error('Erro ao processar flashcards:', error);
      Alert.alert(
        'Erro na Importação',
        `Não foi possível concluir a importação.\n\nTipo: ${error.name || 'Erro Desconhecido'}\nCausa: ${error.message || 'Falha no processamento do texto ou banco de dados.'}`
      );
    }
  };

  const importSyncPayload = async (syncData) => {
    const incomingSets = Array.isArray(syncData.sets) ? syncData.sets : [];
    const deletedDeckIds = Array.isArray(syncData.deletedDeckIds) ? syncData.deletedDeckIds.filter(Boolean) : [];
    const deletedCardIds = Array.isArray(syncData.deletedCardIds) ? syncData.deletedCardIds.filter(Boolean) : [];

    // 1. Remove cartões e conjuntos excluídos no Web Studio (usando índice idx_cards_set_id e PK)
    if (deletedCardIds.length > 0) {
      for (let i = 0; i < deletedCardIds.length; i += 400) {
        const chunk = deletedCardIds.slice(i, i + 400);
        await db.delete(cards).where(inArray(cards.id, chunk));
      }
    }
    if (deletedDeckIds.length > 0) {
      for (let i = 0; i < deletedDeckIds.length; i += 400) {
        const chunk = deletedDeckIds.slice(i, i + 400);
        await db.delete(cards).where(inArray(cards.set_id, chunk));
        await db.delete(sets).where(inArray(sets.id, chunk));
      }
    }

    let upsertedDecksCount = 0;
    let upsertedCardsCount = 0;

    // 2. Upsert de conjuntos e cartões preservando 100% do progresso de estudo existente
    for (const deckData of incomingSets) {
      if (!deckData || typeof deckData !== 'object') continue;
      const deckId = deckData.id ? String(deckData.id) : genId();
      const title = (deckData.title || 'Conjunto Sem Título').trim();
      const description = deckData.description || '';
      const frontLanguage = deckData.frontLanguage || 'pt-BR';
      const backLanguage = deckData.backLanguage || 'en-US';
      const priority = Number(deckData.priority || 0);

      await db
        .insert(sets)
        .values({
          id: deckId,
          title,
          description,
          frontLanguage,
          backLanguage,
          priority,
          next_review_date: Number(deckData.next_review_date || Date.now()),
          last_review_date: Number(deckData.last_review_date || 0),
          totalReviews: Number(deckData.totalReviews || 0),
        })
        .onConflictDoUpdate({
          target: sets.id,
          set: {
            title,
            description,
            frontLanguage,
            backLanguage,
            priority,
          },
        });

      upsertedDecksCount++;

      const deckCards = Array.isArray(deckData.cards) ? deckData.cards : [];
      for (const cardData of deckCards) {
        const front = (cardData.front || cardData.frente || '').trim();
        const back = (cardData.back || cardData.verso || '').trim();
        if (!front || !back) continue;

        const cardId = cardData.id ? String(cardData.id) : genId();
        const tag = cardData.tag ? String(cardData.tag).trim() : null;
        const isImportant = cardData.isImportant ? 1 : 0;

        await db
          .insert(cards)
          .values({
            id: cardId,
            set_id: deckId,
            front,
            back,
            tag,
            isImportant,
            next_review_date: Number(cardData.next_review_date || Date.now()),
            ease_factor: Number(cardData.ease_factor || 250),
            difficultyStatus: cardData.difficultyStatus || 'new',
          })
          .onConflictDoUpdate({
            target: cards.id,
            set: {
              set_id: deckId,
              front,
              back,
              tag,
              isImportant,
            },
          });

        upsertedCardsCount++;
      }

      // 3. Recalcula next_review_date do conjunto com base no índice idx_cards_set_id + idx_cards_next_review_date
      const minRow = await db
        .select({ minDate: sql`MIN(${cards.next_review_date})`.mapWith(Number) })
        .from(cards)
        .where(eq(cards.set_id, deckId))
        .get();

      if (minRow && minRow.minDate !== null && !Number.isNaN(minRow.minDate)) {
        await db.update(sets).set({ next_review_date: minRow.minDate }).where(eq(sets.id, deckId));
      }
    }

    Alert.alert(
      'Sincronização Concluída!',
      `Conjuntos atualizados/importados: ${upsertedDecksCount}\nCartões processados: ${upsertedCardsCount}\nExclusões aplicadas: ${deletedDeckIds.length + deletedCardIds.length}\n\nSeu histórico de revisões foi 100% preservado!`
    );
  };

  const normalizeWifiBaseUrl = (hostInput) => {
    const clean = (hostInput || '').trim().replace(/\/+$/, '');
    if (!clean) return 'http://10.0.2.2:3000';
    return clean.startsWith('http://') || clean.startsWith('https://') ? clean : `http://${clean}`;
  };

  const handleWifiPushToSite = async () => {
    if (wifiSyncLoading) return;
    try {
      setWifiSyncLoading(true);
      const baseUrl = normalizeWifiBaseUrl(wifiHost);
      await AsyncStorage.setItem('@wifi_sync_host', wifiHost.trim());

      const setsPayload = [];
      for (const deck of decks) {
        const deckCards = await db.select().from(cards).where(eq(cards.set_id, deck.id)).all();
        setsPayload.push({
          id: deck.id,
          title: deck.title,
          description: deck.description || '',
          frontLanguage: deck.frontLanguage || 'pt-BR',
          backLanguage: deck.backLanguage || 'en-US',
          priority: deck.priority ?? 0,
          next_review_date: deck.next_review_date ?? 0,
          last_review_date: deck.last_review_date ?? 0,
          totalReviews: deck.totalReviews ?? 0,
          cards: deckCards.map(c => ({
            id: c.id,
            front: c.front,
            back: c.back,
            tag: c.tag || null,
            isImportant: c.isImportant ? 1 : 0,
            next_review_date: c.next_review_date ?? 0,
            ease_factor: c.ease_factor ?? 250,
            difficultyStatus: c.difficultyStatus || 'new',
          })),
        });
      }

      const response = await fetch(`${baseUrl}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'flashcards_sync_v1',
          source: 'app',
          deletedDeckIds: [],
          deletedCardIds: [],
          sets: setsPayload,
        }),
      });

      if (!response.ok) {
        throw new Error(`Servidor respondeu com status ${response.status}`);
      }

      Alert.alert(
        'Enviado para o Site! 📡',
        `${setsPayload.length} conjunto(s) enviados pelo Wi-Fi para o seu computador.\n\nOlhe o navegador do PC — seus cartões já estão prontos lá para editar ou adicionar novos!`
      );
    } catch (error) {
      console.error('Erro no envio Wi-Fi:', error);
      Alert.alert(
        'Não foi possível conectar ao PC',
        `Verifique se:\n1. O comando "npm run studio" está rodando no PC.\n2. O IP digitado (${wifiHost}) aparece no topo do site no PC.\n3. Celular e PC estão no mesmo Wi-Fi.`
      );
    } finally {
      setWifiSyncLoading(false);
    }
  };

  const handleWifiPullFromSite = async () => {
    if (wifiSyncLoading) return;
    try {
      setWifiSyncLoading(true);
      const baseUrl = normalizeWifiBaseUrl(wifiHost);
      await AsyncStorage.setItem('@wifi_sync_host', wifiHost.trim());

      const response = await fetch(`${baseUrl}/api/sync`);
      if (!response.ok) {
        throw new Error(`Servidor respondeu com status ${response.status}`);
      }

      const syncData = await response.json();
      if (!syncData || !Array.isArray(syncData.sets) || syncData.sets.length === 0) {
        Alert.alert('Site Vazio', 'Nenhum conjunto encontrado no servidor Wi-Fi do PC.');
        return;
      }

      // Baixa automaticamente qualquer imagem ilustrativa local:// criada no Site via Wi-Fi
      const imgDir = `${FileSystem.documentDirectory}card_images/`;
      const dirInfo = await FileSystem.getInfoAsync(imgDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(imgDir, { intermediates: true });
      }

      const localImgRegex = /<img[^>]*>\s*local:\/\/([^<\s]+)\s*<\/img>/gi;
      const filesToDownload = new Set();

      for (const s of syncData.sets) {
        for (const c of s.cards || []) {
          const texts = [c.front || '', c.back || ''];
          for (const t of texts) {
            let match;
            while ((match = localImgRegex.exec(t)) !== null) {
              if (match[1]) filesToDownload.add(match[1].trim());
            }
            localImgRegex.lastIndex = 0;
          }
        }
      }

      for (const fileName of filesToDownload) {
        const localUri = `${imgDir}${fileName}`;
        const fileInfo = await FileSystem.getInfoAsync(localUri);
        if (!fileInfo.exists) {
          try {
            await FileSystem.downloadAsync(`${baseUrl}/images/${fileName}`, localUri);
          } catch (imgErr) {
            console.warn('Falha ao baixar imagem via Wi-Fi:', fileName, imgErr);
          }
        }
      }

      setWifiModalVisible(false);
      await importSyncPayload(syncData);
    } catch (error) {
      console.error('Erro ao puxar via Wi-Fi:', error);
      Alert.alert(
        'Não foi possível receber do PC',
        `Verifique se o servidor Wi-Fi está ativo no PC e se o endereço (${wifiHost}) está correto.`
      );
    } finally {
      setWifiSyncLoading(false);
    }
  };

  const handleJSONClipboardImport = async () => {
    try {
      console.log('=== INICIANDO IMPORTAÇÃO DE JSON DA ÁREA DE TRANSFERÊNCIA ===');
      const clipboardContent = await Clipboard.getStringAsync();

      if (!clipboardContent || !clipboardContent.trim()) {
        Alert.alert('Área de Transferência Vazia', 'Não há nenhum conteúdo copiado na sua área de transferência para importar.');
        return;
      }

      // Limpeza preventiva de caracteres invisíveis
      const sanitizedContent = clipboardContent
        .replace(/\u00A0/g, ' ') // Substitui Non-breaking spaces por espaço normal
        .replace(/[\u200B-\u200D\uFEFF]/g, ''); // Remove Zero-width spaces e BOM

      let parsedData;
      try {
        parsedData = JSON.parse(sanitizedContent);
      } catch (jsonError) {
        Alert.alert('JSON Inválido', 'JSON Inválido ou mal formatado.');
        return;
      }

      if (parsedData && typeof parsedData === 'object' && parsedData.type === 'flashcards_sync_v1' && Array.isArray(parsedData.sets)) {
        setImportModalVisible(false);
        await importSyncPayload(parsedData);
        return;
      }

      let cardsArray = parsedData;

      // Verifica se a propriedade cartoes existe e é um array antes de iterar
      if (parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)) {
        if (parsedData.cartoes && Array.isArray(parsedData.cartoes)) {
          cardsArray = parsedData.cartoes;
        } else {
          Alert.alert('Formato Inválido', 'O objeto JSON deve conter uma propriedade "cartoes" que seja um array.');
          return;
        }
      } else if (!Array.isArray(cardsArray)) {
        Alert.alert('Formato Inválido', 'O JSON fornecido não é um array válido e não possui a propriedade "cartoes".');
        return;
      }

      // Normaliza os nomes das propriedades para se adequar ao esquema (front/back)
      const normalizedCards = cardsArray.map(item => {
        if (!item || typeof item !== 'object') return item;
        return {
          front: item.front || item.frente || '',
          back: item.back || item.verso || ''
        };
      });

      let validatedCards;
      try {
        validatedCards = flashcardSchema.parse(normalizedCards);
      } catch (zodError) {
        if (zodError instanceof z.ZodError) {
          const errorsFormatted = zodError.errors.map((err) => {
            const index = typeof err.path[0] === 'number' ? `no cartão #${err.path[0] + 1}` : '';
            const field = err.path[1] ? `campo '${err.path[1]}'` : '';
            const location = [index, field].filter(Boolean).join(', ');
            return `- ${location ? `${location}: ` : ''}${err.message}`;
          }).join('\n');

          Alert.alert('Erro de Validação JSON', `O JSON possui os seguintes problemas:\n\n${errorsFormatted}`);
        } else {
          Alert.alert('Erro de Validação', 'Ocorreu um erro ao validar os dados do JSON.');
        }
        return;
      }

      if (validatedCards.length === 0) {
        Alert.alert('Importação Vazia', 'Nenhum cartão foi encontrado no JSON fornecido.');
        return;
      }

      const newDeckId = genId();
      const title = `Importado via JSON (${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`;

      await db.insert(sets).values({
        id: newDeckId,
        title: title,
        description: 'Conjunto criado por importação de JSON da área de transferência.',
        frontLanguage: 'pt-BR',
        backLanguage: 'en-US',
      }).returning();

      for (const cardData of validatedCards) {
        await db.insert(cards).values({
          id: genId(),
          set_id: newDeckId,
          front: cardData.front.trim(),
          back: cardData.back.trim(),
          next_review_date: Date.now(),
          ease_factor: 250,
          difficultyStatus: 'new',
        }).returning();
      }

      setImportModalVisible(false);
      Alert.alert('Sucesso', `Conjunto '${title}' criado com sucesso com ${validatedCards.length} cartões!`);

    } catch (error) {
      console.error('Erro na importação JSON da área de transferência:', error);
      Alert.alert('Erro', 'Ocorreu um erro ao salvar o JSON no banco de dados local.');
    }
  };

  const handleImport = () => {
    setImportText('');
    setImportModalVisible(true);
  };

  const handleFileImport = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const file = result.assets[0];
      const fileName = file.name.toLowerCase();

      if (!fileName.endsWith('.txt') && !fileName.endsWith('.md') && !fileName.endsWith('.json')) {
        Alert.alert('Formato Inválido', 'Por favor, selecione um arquivo .txt, .md ou .json');
        return;
      }

      let fileContent = '';
      try {
        fileContent = await FileSystem.readAsStringAsync(file.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      } catch (readError) {
        console.warn('Fallback: readAsStringAsync falhou, tentando fetch.', readError);
        const response = await fetch(file.uri);
        fileContent = await response.text();
      }

      console.log('=== IMPORTAÇÃO DE ARQUIVO ===');
      console.log('Arquivo:', fileName);
      console.log('Tamanho (caracteres):', fileContent.length);

      // Tenta decodificar como JSON primeiro aplicando a higienização rigorosa
      const sanitizedContent = fileContent
        .replace(/[\r\n]+/g, ' ') // Remove quebras de linha literais
        .replace(/\t/g, ' ') // Remove tabulações literais
        .replace(/[“”]/g, '"') // Converte aspas duplas inteligentes para aspas padrão
        .replace(/[‘’]/g, "'") // Converte aspas simples inteligentes para aspas padrão
        .replace(/\u00A0/g, ' ') // Remove espaços inquebráveis
        .replace(/[\u200B-\u200D\uFEFF]/g, '') // Remove caracteres invisíveis/BOM
        .trim();

      let isJson = false;
      let parsedData = null;

      if (sanitizedContent.startsWith('{') || sanitizedContent.startsWith('[')) {
        try {
          parsedData = JSON.parse(sanitizedContent);
          isJson = true;
        } catch (e) {
          console.warn('Arquivo não é JSON válido ou tem erros de sintaxe, fallback para modo TXT.');
        }
      }

      setImportModalVisible(false);

      if (isJson && parsedData && typeof parsedData === 'object' && parsedData.type === 'flashcards_sync_v1' && Array.isArray(parsedData.sets)) {
        // == FLUXO SYNC V1 (WEB STUDIO) — UPSERT PRESERVANDO PROGRESSO ==
        await importSyncPayload(parsedData);
        return;
      }

      if (isJson && parsedData && typeof parsedData === 'object' && Array.isArray(parsedData.cartoes)) {
        // == FLUXO JSON ==
        const cartoesMapeados = parsedData.cartoes.map(item => ({
          frente: item.frente || item.front || '',
          verso: item.verso || item.back || ''
        })).filter(c => c.frente.trim() !== '' && c.verso.trim() !== '');

        if (cartoesMapeados.length === 0) {
          Alert.alert('Arquivo Vazio', 'A propriedade "cartoes" não contém itens válidos no JSON.');
          return;
        }

        const newDeckId = genId();
        const title = parsedData.conjunto || `Importado via JSON (${new Date().toLocaleDateString('pt-BR')})`;
        const desc = parsedData.descricao || 'Conjunto criado por importação de arquivo JSON.';

        await db.insert(sets).values({
          id: newDeckId,
          title: title,
          description: desc,
          frontLanguage: 'pt-BR',
          backLanguage: 'en-US',
        }).returning();

        for (const cardData of cartoesMapeados) {
          await db.insert(cards).values({
            id: genId(),
            set_id: newDeckId,
            front: cardData.frente.trim(),
            back: cardData.verso.trim(),
            tag: cardData.tag ? cardData.tag.trim() : null,
            next_review_date: Date.now(),
            ease_factor: 250,
            difficultyStatus: 'new',
          }).returning();
        }

        Alert.alert('Sucesso', `Conjunto '${title}' importado via JSON com ${cartoesMapeados.length} cartões!`);
      } else {
        // == FLUXO TXT PROPRIETÁRIO (#CONJUNTO) ==
        await processarDeckDeFlashcards(fileContent);
      }

    } catch (error) {
      console.error('Erro ao importar arquivo:', error);
      Alert.alert('Erro', 'Ocorreu um erro ao tentar ler o arquivo selecionado.');
    }
  };

  const handleMenuClick = async (action) => {
    const deckId = menuAtivo;
    const deck = decks.find(d => d.id === deckId);
    setMenuAtivo(null);
    if (!deck) return;

    if (action === 'edit') {
      setActionDeckId(deckId);
      setEditTitle(deck.title);
      setEditDesc(deck.description || '');
      setEditFrontLang(deck.frontLanguage || 'pt-BR');
      setEditBackLang(deck.backLanguage || 'en-US');
      setEditModal(true);
    } else if (action === 'add') {
      setActionDeckId(deckId);
      setCardFront('');
      setCardBack('');
      setCardTag('');
      setCardModal(true);
    } else if (action === 'share' || action === 'export') {
      const deckCards = await db.select().from(cards).where(eq(cards.set_id, deckId)).all();
      if (action === 'export') {
        setExportActionDeckId(deckId);
        setExportFormat('json');
        setExportFileName(deck.title.replace(/[^a-zA-Z0-9_-]/g, '_'));
        setExportModalVisible(true);
      } else {
        if (deckCards.length === 0) {
          Alert.alert('Baralho Vazio', 'Não há cartões neste conjunto para compartilhar.');
          return;
        }
        const textToShare = deckCards.map(c => `P: ${c.front}\nR: ${c.back}`).join('\n\n');
        await Share.share({ message: `Confira meu conjunto de estudos "${deck.title}":\n\n${textToShare}` });
      }
    } else if (action === 'archive') {
      Alert.alert('Arquivar', 'A funcionalidade de arquivamento será disponibilizada na próxima atualização!');
    }
  };

  const handleExportAllMD = async () => {
    setDailyGoalMenuVisible(false);
    setExportActionDeckId(null);
    setExportFormat('json');
    setExportFileName('flashcards_sync_backup');
    setExportModalVisible(true);
  };

  const executeFileExport = async () => {
    if (!exportFileName.trim()) {
      Alert.alert('Nome inválido', 'Por favor, insira um nome para o arquivo.');
      return;
    }
    
    try {
      const isAll = exportActionDeckId === null;
      const decksToExport = isAll ? decks : decks.filter(d => d.id === exportActionDeckId);

      if (exportFormat === 'json') {
        const setsPayload = [];
        for (const deck of decksToExport) {
          const deckCards = await db.select().from(cards).where(eq(cards.set_id, deck.id)).all();
          setsPayload.push({
            id: deck.id,
            title: deck.title,
            description: deck.description || '',
            frontLanguage: deck.frontLanguage || 'pt-BR',
            backLanguage: deck.backLanguage || 'en-US',
            priority: deck.priority ?? 0,
            next_review_date: deck.next_review_date ?? 0,
            last_review_date: deck.last_review_date ?? 0,
            totalReviews: deck.totalReviews ?? 0,
            cards: deckCards.map(c => ({
              id: c.id,
              front: c.front,
              back: c.back,
              tag: c.tag || null,
              isImportant: c.isImportant ? 1 : 0,
              next_review_date: c.next_review_date ?? 0,
              ease_factor: c.ease_factor ?? 250,
              difficultyStatus: c.difficultyStatus || 'new',
            })),
          });
        }

        const syncPayload = {
          type: 'flashcards_sync_v1',
          exportedAt: Date.now(),
          deletedDeckIds: [],
          deletedCardIds: [],
          sets: setsPayload,
        };

        const baseName = exportFileName.trim().replace(/\.(txt|json)$/i, '');
        const safeName = `${baseName}.json`;
        const fileUri = `${FileSystem.cacheDirectory}${safeName}`;

        await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(syncPayload, null, 2), {
          encoding: FileSystem.EncodingType.UTF8,
        });

        const isSharingAvailable = await Sharing.isAvailableAsync();
        if (isSharingAvailable) {
          await Sharing.shareAsync(fileUri, {
            mimeType: 'application/json',
            dialogTitle: 'Exportar JSON para o Web Studio',
            UTI: 'public.json',
          });
        } else {
          Alert.alert('Erro', 'O compartilhamento não está disponível neste dispositivo.');
        }

        setExportModalVisible(false);
        return;
      }
      
      let textToExport = '';
      for (const deck of decksToExport) {
        const deckCards = await db.select().from(cards).where(eq(cards.set_id, deck.id)).all();
        textToExport += `#CONJUNTO: ${deck.title}\n`;
        if (deck.description) textToExport += `#DESCRIÇÃO: ${deck.description}\n`;
        textToExport += '\n';
        deckCards.forEach(c => { 
          textToExport += `#CARTÃO\nFRENTE: ${c.front}\nVERSO: ${c.back}\n`; 
          if (c.tag) textToExport += `TAG: ${c.tag}\n`;
          textToExport += '\n';
        });
      }
      
      const baseName = exportFileName.trim().replace(/\.(txt|json)$/i, '');
      const safeName = `${baseName}.txt`;
      const fileUri = `${FileSystem.cacheDirectory}${safeName}`;
      
      await FileSystem.writeAsStringAsync(fileUri, textToExport.trim(), { encoding: FileSystem.EncodingType.UTF8 });
      
      const isSharingAvailable = await Sharing.isAvailableAsync();
      if (isSharingAvailable) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/plain',
          dialogTitle: 'Salvar Arquivo de Flashcards',
          UTI: 'public.plain-text'
        });
      } else {
        Alert.alert('Erro', 'O compartilhamento não está disponível neste dispositivo.');
      }
      
      setExportModalVisible(false);
    } catch (error) {
      console.error('Erro ao exportar arquivo:', error);
      Alert.alert('Erro', `Ocorreu um erro ao gerar o arquivo de exportação: ${error.message}`);
    }
  };

  const onUpdateDeck = async (id, t, d, fL, bL) => {
    try {
      await db.update(sets).set({ title: t, description: d, frontLanguage: fL, backLanguage: bL }).where(eq(sets.id, id)).returning();
    } catch (e) { console.error(e); }
  };
  const onDeleteDeck = async (id) => {
    try {
      await db.delete(cards).where(eq(cards.set_id, id)).returning();
      await db.delete(sets).where(eq(sets.id, id)).returning();
    } catch (e) { console.error(e); }
  };
  const onAddCard = async (id, f, b, t) => {
    try {
      const newCardId = genId();
      await db.insert(cards).values({
        id: newCardId,
        set_id: id,
        front: f,
        back: b,
        tag: t ? t.trim() : null,
        next_review_date: Date.now(),
        ease_factor: 250,
        difficultyStatus: 'new'
      }).returning();
    } catch (e) { console.error(e); }
  };

  const handleReviewAll = () => navigation.navigate('Review', { reviewAll: true, studyMode: 'review' });
  const handlePracticeAll = () => navigation.navigate('Review', { practiceAll: true, studyMode: 'practice' });

  const cicloConfig = useCicloConfigStore();
  const handleCycleStudy = async () => {
    try {
      const ciclo = await buildCycleCards({
        qtdConjuntosAtrasados: cicloConfig.qtdConjuntosAtrasados,
        cardsPorConjuntoAtrasado: cicloConfig.cardsPorConjuntoAtrasado,
        cardsPorConjuntoObrigatorio: cicloConfig.cardsPorConjuntoObrigatorio,
        cardsErrosAnteriores: cicloConfig.cardsErrosAnteriores,
        cardsImportantes: cicloConfig.cardsImportantes,
        qtdConjuntosFixosPorCiclo: cicloConfig.qtdConjuntosFixosPorCiclo,
        cardsPorConjuntoFixo: cicloConfig.cardsPorConjuntoFixo,
        limiteAtivo: cicloConfig.limiteAtivo,
        limiteDiarioTotal: cicloConfig.limiteDiarioTotal,
        conjuntosFixosSelecionados: cicloConfig.conjuntosFixosSelecionados,
        qtdConjuntosAleatorios: cicloConfig.qtdConjuntosAleatorios,
        cardsPorConjuntoAleatorio: cicloConfig.cardsPorConjuntoAleatorio,
        globalTagLimit: cicloConfig.globalTagLimit,
        surpriseTagsCount: cicloConfig.surpriseTagsCount,
        cardsPerSurpriseTag: cicloConfig.cardsPerSurpriseTag,
        apenasNaoAprendidosObrigatorio: cicloConfig.apenasNaoAprendidosObrigatorio,
      });
      if (ciclo.cards.length === 0) {
        Alert.alert('Ciclo Vazio', 'Nenhum card disponível para o ciclo de estudo com as configurações atuais.');
        return;
      }
      navigation.navigate('Review', { cycleCardIds: ciclo.cards.map(c => c.id) });
    } catch (e) {
      console.error('Erro ao montar ciclo:', e);
      Alert.alert('Erro', 'Não foi possível montar o ciclo de estudo.');
    }
  };

  const filteredDecks = decks.filter(deck => {
    const query = cardSearchQuery.trim().toLowerCase();
    if (query.length === 0) return true;
    return (deck.title || '').toLowerCase().includes(query);
  });

  const deckStatsMap = useMemo(() => {
    return new Map(deckStats.map(s => [s.setId, s]));
  }, [deckStats]);

  const sortedDecks = useMemo(() => {
    const now = Date.now();
    const list = [...filteredDecks];

    const getStats = (deck) => deckStatsMap.get(deck.id) || { total: 0, memorized: 0, errors: 0 };

    list.sort((a, b) => {
      const statsA = getStats(a);
      const statsB = getStats(b);

      if (sortMode === 'alphabetical') {
        return (a.title || '').localeCompare(b.title || '', 'pt-BR', { sensitivity: 'base' });
      }

      if (sortMode === 'atrasados') {
        const overdueA = (a.next_review_date || 0) <= now ? 0 : 1;
        const overdueB = (b.next_review_date || 0) <= now ? 0 : 1;
        if (overdueA !== overdueB) return overdueA - overdueB;
        const dateA = a.next_review_date || 0;
        const dateB = b.next_review_date || 0;
        if (dateA !== dateB) return dateA - dateB;
        return (a.title || '').localeCompare(b.title || '', 'pt-BR', { sensitivity: 'base' });
      }

      if (sortMode === 'prioridade') {
        const priorityA = a.priority ?? 9999;
        const priorityB = b.priority ?? 9999;
        if (priorityA !== priorityB) return priorityA - priorityB;
        return (a.title || '').localeCompare(b.title || '', 'pt-BR', { sensitivity: 'base' });
      }

      if (sortMode === 'erros') {
        if (statsA.errors !== statsB.errors) return statsB.errors - statsA.errors;
        return (a.title || '').localeCompare(b.title || '', 'pt-BR', { sensitivity: 'base' });
      }

      return 0;
    });

    return list;
  }, [filteredDecks, deckStatsMap, sortMode]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      {/* Header Principal */}
      <View style={{
        paddingHorizontal: 20,
        paddingTop: insets.top + 8,
        paddingBottom: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: theme.bg,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity
            onPress={() => setMenuVisible(true)}
            style={{
                width: 44,
                height: 44,
                borderRadius: 12,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="menu-outline" size={24} color={theme.textPrimary} />
          </TouchableOpacity>
          <View>
            <Text style={{ fontSize: 13, color: theme.textSecondary, fontWeight: '600' }}>Flashcards Pro</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: theme.textPrimary }}>Meus Baralhos</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            onPress={() => setIsSearching(!isSearching)}
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              backgroundColor: isSearching ? theme.accentSoft : theme.surface,
              borderWidth: 1,
              borderColor: isSearching ? theme.accent : theme.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name={isSearching ? "close-outline" : "search-outline"} size={22} color={isSearching ? theme.accent : theme.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Campo de Pesquisa */}
      {isSearching && (
        <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.accent,
            borderRadius: 14,
            paddingHorizontal: 14,
            height: 48,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.05,
            shadowRadius: 8,
            elevation: 2,
          }}>
            <Ionicons name="search-outline" size={20} color={theme.accent} style={{ marginRight: 8 }} />
            <TextInput
              style={{ flex: 1, color: theme.textPrimary, fontSize: 15 }}
              placeholder="Pesquisar baralhos e cartões..."
              placeholderTextColor={theme.textSecondary}
              value={cardSearchQuery}
              onChangeText={setCardSearchQuery}
              autoFocus
            />
            {cardSearchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setCardSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Resultados da busca direta em cartões */}
      {cardSearchResults.length > 0 && (
        <View style={{ backgroundColor: theme.surface, marginHorizontal: 20, borderRadius: 14, padding: 12, marginBottom: 12, maxHeight: 180, borderWidth: 1, borderColor: theme.border, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 10, elevation: 3 }}>
          <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 8 }}>Resultados encontrados ({cardSearchResults.length}):</Text>
          <FlatList
            data={cardSearchResults}
            keyExtractor={item => String(item.id)}
            renderItem={({ item }) => {
              const parentDeck = decks.find(d => d.id === item.set_id);
              return (
                <TouchableOpacity
                  style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.border }}
                  onPress={() => {
                    setCardSearchQuery('');
                    navigation.navigate('DeckDetails', { deckId: item.set_id });
                  }}
                >
                  <Text style={{ color: theme.textPrimary, fontWeight: '700', fontSize: 14 }}>{item.front}</Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 13, marginTop: 2 }}>{item.back}</Text>
                  {parentDeck && <Text style={{ color: theme.accent, fontSize: 11, marginTop: 4, fontWeight: '600' }}>📁 {parentDeck.title}</Text>}
                </TouchableOpacity>
              );
            }}
          />
        </View>
      )}

      {/* Painel de Metas & Estatísticas Rápidas */}
      <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
        <View style={{
          backgroundColor: theme.surface,
          borderRadius: 14,
          padding: 14,
          borderWidth: 1,
          borderColor: theme.border,
        }}>
          {/* Top row da Meta */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: theme.accentSoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <Ionicons name="flame" size={22} color={theme.accent} />
              </View>
              <View>
                <Text style={{ fontSize: 12, color: theme.textSecondary, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Meta Diária
                </Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
                  {cardsReviewedToday} <Text style={{ fontSize: 13, fontWeight: '500', color: theme.textSecondary }}>/ {dailyGoal} revisados hoje</Text>
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => setDailyGoalMenuVisible(true)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8 }}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Barra de progresso da meta */}
          <View style={{ marginTop: 12, marginBottom: 14 }}>
            <View style={{ height: 5, backgroundColor: theme.border, borderRadius: 3, overflow: 'hidden' }}>
              <View
                style={{
                  height: '100%',
                  width: `${Math.min((cardsReviewedToday / (dailyGoal || 1)) * 100, 100)}%`,
                  backgroundColor: theme.accent,
                  borderRadius: 3,
                }}
              />
            </View>
          </View>

          {/* Divisor sutil e estatísticas secundárias */}
          <View style={{ height: 1, backgroundColor: theme.border, marginBottom: 12 }} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary, fontVariant: ['tabular-nums'] }}>
                {totalCardsCount}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '600', marginTop: 1 }}>
                Total de Cards
              </Text>
            </View>
            <View style={{ width: 1, height: 24, backgroundColor: theme.border }} />
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary, fontVariant: ['tabular-nums'] }}>
                {decks.length}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '600', marginTop: 1 }}>
                Baralhos
              </Text>
            </View>
            <View style={{ width: 1, height: 24, backgroundColor: theme.border }} />
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: theme.success, fontVariant: ['tabular-nums'] }}>
                {Math.round(totalCardsCount > 0 ? (deckStats.reduce((acc, curr) => acc + (curr.memorized || 0), 0) / totalCardsCount) * 100 : 0)}%
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '600', marginTop: 1 }}>
                Domínio Médio
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Ações Rápidas de Estudo */}
      <View style={{ paddingHorizontal: 20, marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity
            onPress={handleReviewAll}
            activeOpacity={0.8}
            style={{
              flex: 1.2,
              backgroundColor: theme.accent,
              borderRadius: 12,
              minHeight: 46,
              paddingVertical: 10,
              paddingHorizontal: 4,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 4,
            }}
          >
            <Ionicons name="refresh" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Revisão</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleCycleStudy}
            activeOpacity={0.8}
            style={{
              flex: 1,
              backgroundColor: theme.surface,
              borderRadius: 12,
              minHeight: 46,
              paddingVertical: 10,
              paddingHorizontal: 4,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 4,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Ionicons name="sync" size={16} color={theme.textPrimary} />
            <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>Ciclo</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handlePracticeAll}
            activeOpacity={0.8}
            style={{
              flex: 1,
              backgroundColor: theme.surface,
              borderRadius: 12,
              minHeight: 46,
              paddingVertical: 10,
              paddingHorizontal: 4,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 4,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Ionicons name="create-outline" size={16} color={theme.textPrimary} />
            <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>Prática</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleFindDuplicateCards}
            activeOpacity={0.8}
            accessibilityLabel="Detectar duplicatas"
            style={{
              width: 46,
              backgroundColor: theme.surface,
              borderRadius: 12,
              minHeight: 46,
              paddingVertical: 10,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Ionicons name="copy-outline" size={17} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Cabeçalho da Lista de Baralhos & Ordenação */}
      <View style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        marginBottom: 10,
      }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
          Baralhos ({sortedDecks.length})
        </Text>
        <TouchableOpacity
          onPress={() => setSortMenuVisible(true)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: theme.surface,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Ionicons name="swap-vertical" size={14} color={theme.textSecondary} />
          <Text style={{ fontSize: 12, fontWeight: '600', color: theme.textSecondary }}>
            {SORT_MODES.find(m => m.key === sortMode)?.label}
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={sortedDecks}
        keyExtractor={item => String(item.id)}
        renderItem={({ item }) => {
          const stats = deckStats.find(s => s.setId === item.id) || { total: 0, memorized: 0 };
          return (
            <DeckItem
              deck={item}
              stats={stats}
              isTarget={targetReviewDecks?.includes(item.id)}
              setMenuAtivo={setMenuAtivo}
            />
          );
        }}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 32 }}>
            <View style={{
              width: 72,
              height: 72,
              borderRadius: 24,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}>
              <Ionicons name="library-outline" size={36} color={theme.textSecondary} />
            </View>
            <Text style={{ fontSize: 17, fontWeight: '700', color: theme.textPrimary, textAlign: 'center', marginBottom: 6 }}>
              {cardSearchQuery ? 'Nenhum baralho encontrado' : 'Nenhum baralho ainda'}
            </Text>
            <Text style={{ fontSize: 13, color: theme.textSecondary, textAlign: 'center', lineHeight: 18, marginBottom: 20 }}>
              {cardSearchQuery
                ? 'Tente pesquisar por outro termo ou limpe a pesquisa.'
                : 'Crie seu primeiro conjunto de flashcards para iniciar seus estudos!'}
            </Text>
            {!cardSearchQuery && (
              <TouchableOpacity
                onPress={() => setDeckModal(true)}
                style={{
                  backgroundColor: theme.accent,
                  paddingHorizontal: 20,
                  paddingVertical: 12,
                  borderRadius: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Ionicons name="add" size={18} color="#fff" />
                <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>Criar Baralho</Text>
              </TouchableOpacity>
            )}
          </View>
        }
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 110 }}
        style={{ flex: 1 }}
      />

      {/* Barra de Ação Inferior Flutuante */}
      <View style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: theme.surface,
        borderTopWidth: 1,
        borderTopColor: theme.border,
        paddingHorizontal: 20,
        paddingTop: 10,
        paddingBottom: Math.max(insets.bottom, 12),
        flexDirection: 'row',
        gap: 10,
      }}>
        <TouchableOpacity
          onPress={() => setWifiModalVisible(true)}
          style={{
            flex: 0.95,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.accent,
            borderRadius: 12,
            height: 48,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Ionicons name="wifi-outline" size={17} color={theme.accent} />
          <Text style={{ fontSize: 13, fontWeight: '700', color: theme.accent }}>Wi-Fi PC</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleImport}
          style={{
            flex: 0.95,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.border,
            borderRadius: 12,
            height: 48,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Ionicons name="cloud-download-outline" size={17} color={theme.textPrimary} />
          <Text style={{ fontSize: 13, fontWeight: '600', color: theme.textPrimary }}>Importar</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setDeckModal(true)}
          style={{
            flex: 1.3,
            backgroundColor: theme.accent,
            borderRadius: 12,
            height: 48,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="add" size={21} color="#fff" />
          <Text style={{ fontSize: 14, fontWeight: '700', color: '#fff' }}>Novo Baralho</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={menuAtivo !== null} transparent={true} animationType="fade" onRequestClose={() => setMenuAtivo(null)}>
        <TouchableOpacity style={styles.contextOverlay} activeOpacity={1} onPress={() => setMenuAtivo(null)}>
          <View style={[styles.contextMenu, { borderRadius: 16, paddingVertical: 8, width: 260 }]}>
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => handleMenuClick('edit')}><Text style={styles.contextMenuText}>✏️  Editar</Text></TouchableOpacity>
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => handleMenuClick('add')}><Text style={styles.contextMenuText}>➕  Adicionar Cartões</Text></TouchableOpacity>
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => handleMenuClick('share')}><Text style={styles.contextMenuText}>🔗  Compartilhar</Text></TouchableOpacity>
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => handleMenuClick('archive')}><Text style={styles.contextMenuText}>📦  Arquivar</Text></TouchableOpacity>
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => handleMenuClick('export')}><Text style={styles.contextMenuText}>📤  Exportar Cartões</Text></TouchableOpacity>
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => { Alert.alert('Em breve!'); setMenuAtivo(null); }}><Text style={styles.contextMenuText}>🔀  Mesclar conjuntos</Text></TouchableOpacity>
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => { Alert.alert('Em breve!'); setMenuAtivo(null); }}><Text style={styles.contextMenuText}>📂  Mover os cartões</Text></TouchableOpacity>
            <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
            <TouchableOpacity style={styles.contextMenuItem} onPress={() => { onDeleteDeck(menuAtivo); setMenuAtivo(null); }}>
              <Text style={[styles.contextMenuText, { color: theme.danger, fontWeight: '700' }]}>🗑️  Excluir</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={dailyGoalMenuVisible} transparent={true} animationType="fade" onRequestClose={() => setDailyGoalMenuVisible(false)}>
        <TouchableOpacity style={styles.contextOverlay} activeOpacity={1} onPress={() => setDailyGoalMenuVisible(false)}>
          <View style={styles.contextMenu}>
            <TouchableOpacity style={styles.contextMenuItem} onPress={handleExportAllMD}>
              <Text style={styles.contextMenuText}>Exportar (MD / TXT)</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={sortMenuVisible} transparent={true} animationType="fade" onRequestClose={() => setSortMenuVisible(false)}>
        <TouchableOpacity style={styles.contextOverlay} activeOpacity={1} onPress={() => setSortMenuVisible(false)}>
          <View style={styles.contextMenu}>
            {SORT_MODES.map(option => (
              <TouchableOpacity 
                key={option.key} 
                style={styles.contextMenuItem} 
                onPress={() => {
                  setSortMode(option.key);
                  setSortMenuVisible(false);
                }}
              >
                <Text style={[
                  styles.contextMenuText, 
                  sortMode === option.key && { color: theme.accent, fontWeight: 'bold' }
                ]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={editModal} transparent animationType="fade" onRequestClose={() => setEditModal(false)}>
        <View style={styles.wsModalOverlay}>
          <View style={styles.wsModalBox}>
            <Text style={styles.wsModalTitle}>Editar Conjunto</Text>
            <TextInput style={styles.wsInput} placeholder="Nome" placeholderTextColor={theme.textSecondary} value={editTitle} onChangeText={setEditTitle} />
            <TextInput style={[styles.wsInput, { marginTop: 10 }]} placeholder="Descrição" placeholderTextColor={theme.textSecondary} value={editDesc} onChangeText={setEditDesc} />
            <Text style={{ color: theme.gray, fontSize: 12, marginTop: 10, marginBottom: 4 }}>Idioma da Frente:</Text>
            <TouchableOpacity style={styles.wsInput} onPress={() => openLangPicker('editFront')}>
              <Text style={{ color: editFrontLang ? theme.textPrimary : theme.textSecondary }}>{renderLangDisplay(editFrontLang)}</Text>
            </TouchableOpacity>
            <Text style={{ color: theme.gray, fontSize: 12, marginTop: 10, marginBottom: 4 }}>Idioma do Verso:</Text>
            <TouchableOpacity style={styles.wsInput} onPress={() => openLangPicker('editBack')}>
              <Text style={{ color: editBackLang ? theme.textPrimary : theme.textSecondary }}>{renderLangDisplay(editBackLang)}</Text>
            </TouchableOpacity>
            <View style={styles.wsModalActions}>
              <TouchableOpacity onPress={() => setEditModal(false)}><Text style={styles.wsModalCancel}>Cancelar</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => { onUpdateDeck(actionDeckId, editTitle, editDesc, editFrontLang, editBackLang); setEditModal(false); }}>
                <View style={styles.wsModalConfirm}><Text style={styles.wsModalConfirmText}>Salvar</Text></View>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={cardModal} transparent animationType="fade" onRequestClose={() => setCardModal(false)}>
        <View style={styles.wsModalOverlay}>
          <View style={styles.wsModalBox}>
            <Text style={styles.wsModalTitle}>Adicionar Cartão</Text>
            <TextInput style={styles.wsInput} placeholder="Frente (Pergunta)" placeholderTextColor={theme.textSecondary} value={cardFront} onChangeText={setCardFront} />
            <TextInput style={[styles.wsInput, { marginTop: 10 }]} placeholder="Verso (Resposta)" placeholderTextColor={theme.textSecondary} value={cardBack} onChangeText={setCardBack} />
            <TextInput style={[styles.wsInput, { marginTop: 10 }]} placeholder="Tag (Opcional)" placeholderTextColor={theme.textSecondary} value={cardTag} onChangeText={setCardTag} />
            <View style={styles.wsModalActions}>
              <TouchableOpacity onPress={() => setCardModal(false)}><Text style={styles.wsModalCancel}>Cancelar</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => { if (cardFront.trim() && cardBack.trim()) { onAddCard(actionDeckId, cardFront, cardBack, cardTag); setCardFront(''); setCardBack(''); setCardTag(''); } }}>
                <View style={styles.wsModalConfirm}><Text style={styles.wsModalConfirmText}>Adicionar +</Text></View>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { if (cardFront.trim() && cardBack.trim()) { onAddCard(actionDeckId, cardFront, cardBack, cardTag); } setCardModal(false); }}>
                <View style={[styles.wsModalConfirm, { backgroundColor: theme.success }]}><Text style={styles.wsModalConfirmText}>Concluir</Text></View>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <CreateDeckModal
        visible={deckModal}
        onClose={() => setDeckModal(false)}
        onCreated={() => {
          // Callback opcional para atualizar a lista principal; o useLiveQuery do DeckListScreen
          // já reagirá à inserção no SQLite automaticamente, mas este callback permite
          // disparar ações adicionais se necessário.
          console.log('Novo conjunto criado com sucesso');
        }}
      />

      <Modal visible={langPickerVisible} transparent animationType="fade" onRequestClose={() => setLangPickerVisible(false)}>
        <TouchableOpacity style={styles.contextOverlay} activeOpacity={1} onPress={() => setLangPickerVisible(false)}>
          <View style={[styles.contextMenu, { width: 300, maxHeight: 400 }]}>
            <Text style={{ color: theme.white, fontSize: 16, fontWeight: 'bold', padding: 16, borderBottomWidth: 1, borderBottomColor: theme.sep }}>Selecionar Idioma</Text>
            <ScrollView>
              {SUPPORTED_LANGUAGES.map(lang => (
                <TouchableOpacity key={lang.code} style={styles.contextMenuItem} onPress={() => selectLanguage(lang.code)}>
                  <Text style={styles.contextMenuText}>{lang.icon}  {lang.name} ({lang.code})</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
      <Modal visible={duplicateModalVisible} transparent animationType="fade" onRequestClose={() => setDuplicateModalVisible(false)}>
        <TouchableOpacity style={styles.contextOverlay} activeOpacity={1} onPress={() => setDuplicateModalVisible(false)}>
          <View style={[styles.contextMenu, { width: '90%', maxHeight: '80%', padding: 16 }]}>
            <Text style={[styles.contextMenuText, { fontSize: 18, fontWeight: 'bold', marginBottom: 12 }]}>Duplicatas de Cartões</Text>
            {duplicateGroups.length === 0 ? (
              <Text style={{ color: theme.white, marginBottom: 16 }}>Nenhuma duplicata encontrada.</Text>
            ) : (
              <ScrollView style={{ marginBottom: 16 }}>
                {duplicateGroups.map((group, index) => (
                  <View key={`${group.front}-${index}`} style={{ marginBottom: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: theme.sep }}>
                    <Text style={{ color: theme.white, fontWeight: 'bold', marginBottom: 6 }}>{group.front}</Text>
                    {group.cards.map((card) => (
                      <View key={card.id} style={{ marginBottom: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <View style={{ flex: 1, paddingRight: 12 }}>
                          <Text style={{ color: theme.white }}>{card.deckTitle}</Text>
                          <Text style={{ color: theme.gray, fontSize: 13 }}>{card.back}</Text>
                        </View>
                        <TouchableOpacity onPress={() => handleDeleteDuplicate(card.id)} style={{ padding: 8 }}>
                          <Text style={{ color: theme.danger, fontSize: 18 }}>🗑️</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity onPress={() => setDuplicateModalVisible(false)}>
              <View style={[styles.wsModalConfirm, { backgroundColor: theme.purple, marginTop: 8 }]}>
                <Text style={styles.wsModalConfirmText}>Fechar</Text>
              </View>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={importModalVisible} transparent animationType="fade" onRequestClose={() => setImportModalVisible(false)}>
        <View style={styles.wsModalOverlay}>
          <View style={styles.wsModalBox}>
            <Text style={styles.wsModalTitle}>Importar Flashcards</Text>
            <Text style={{ color: theme.gray, fontSize: 12, marginBottom: 16 }}>
              ⚠️ O campo de texto tem limite de ~3600 caracteres. Para importar 175+ cartões, use um arquivo.
            </Text>

            <View style={{ backgroundColor: theme.card, padding: 12, borderRadius: 8, marginBottom: 16 }}>
              <Text style={{ color: theme.white, fontSize: 13, fontWeight: 'bold', marginBottom: 4 }}>Formatação Aceita:</Text>
              <Text style={{ color: theme.gray, fontSize: 12, fontFamily: 'monospace' }}>
                #CONJUNTO: Nome do Conjunto{'\n'}
                #DESCRIÇÃO: (Opcional){'\n\n'}
                #CARTÃO{'\n'}
                FRENTE: Pergunta 1{'\n'}
                VERSO: Resposta 1{'\n'}
                TAG: (Opcional){'\n\n'}
                #CARTÃO{'\n'}
                FRENTE: Pergunta 2{'\n'}
                VERSO: Resposta 2
              </Text>
            </View>

            <Text style={{ color: theme.white, fontSize: 14, fontWeight: 'bold', marginBottom: 8 }}>Opção 1: Arquivo (.txt / .md)</Text>
            <TouchableOpacity onPress={handleFileImport} style={{ marginBottom: 16 }}>
              <View style={[styles.wsModalConfirm, { width: '100%', backgroundColor: theme.accent }]}>
                <Text style={styles.wsModalConfirmText}>📂 Selecionar Arquivo</Text>
              </View>
            </TouchableOpacity>

            <Text style={{ color: theme.white, fontSize: 14, fontWeight: 'bold', marginBottom: 8 }}>Opção 2: Área de Transferência (JSON)</Text>
            <TouchableOpacity onPress={handleJSONClipboardImport} style={{ marginBottom: 16 }}>
              <View style={[styles.wsModalConfirm, { width: '100%', backgroundColor: theme.accent }]}>
                <Text style={styles.wsModalConfirmText}>📋 Importar JSON Copiado</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                if (tempImportText) {
                  setImportText(tempImportText);
                } else {
                  Alert.alert('Aviso', 'O texto de teste está vazio.');
                }
              }}
              style={{ marginBottom: 12 }}
            >
              <View style={[styles.wsModalConfirm, { width: '100%', backgroundColor: theme.success }]}>
                <Text style={styles.wsModalConfirmText}>🧪 Preencher Texto de Teste (TXT)</Text>
              </View>
            </TouchableOpacity>

            <Text style={{ color: theme.white, fontSize: 14, fontWeight: 'bold', marginBottom: 8 }}>Opção 3: Colar Texto (limitado)</Text>
            <TextInput
              style={[styles.wsInput, { height: 120, textAlignVertical: 'top' }]}
              placeholder="Cole pequenos conjuntos aqui..."
              placeholderTextColor={theme.textSecondary}
              multiline
              scrollEnabled
              maxLength={3500}
              value={importText}
              onChangeText={setImportText}
            />
            <View style={[styles.wsModalActions, { marginTop: 16 }]}>
              <TouchableOpacity onPress={() => setImportModalVisible(false)}>
                <Text style={styles.wsModalCancel}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { if (importText.trim()) { processarDeckDeFlashcards(importText); setImportModalVisible(false); } else { Alert.alert('Erro', 'O texto está vazio.'); } }} >
                <View style={styles.wsModalConfirm}><Text style={styles.wsModalConfirmText}>Importar Texto</Text></View>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Sincronização Wi-Fi com o Site no PC */}
      <Modal visible={wifiModalVisible} transparent animationType="fade" onRequestClose={() => setWifiModalVisible(false)}>
        <View style={styles.wsModalOverlay}>
          <View style={styles.wsModalBox}>
            <Text style={styles.wsModalTitle}>📡 Sincronizar Wi-Fi com o PC</Text>
            <Text style={{ color: theme.gray, fontSize: 12, marginBottom: 12, lineHeight: 18 }}>
              Digite o endereço IP:Porta que aparece no topo verde do site aberto no seu computador (ou use 10.0.2.2:3000 no Emulador Android):
            </Text>

            <TextInput
              style={styles.wsInput}
              placeholder="Ex: 192.168.1.15:3000"
              placeholderTextColor={theme.textSecondary}
              value={wifiHost}
              onChangeText={setWifiHost}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 16 }}>
              <TouchableOpacity
                onPress={() => setWifiHost('10.0.2.2:3000')}
                style={{ backgroundColor: theme.card, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: theme.border }}
              >
                <Text style={{ color: theme.accent, fontSize: 11, fontWeight: 'bold' }}>🤖 Emulador (10.0.2.2:3000)</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity onPress={handleWifiPushToSite} disabled={wifiSyncLoading} style={{ marginBottom: 10 }}>
              <View style={[styles.wsModalConfirm, { width: '100%', backgroundColor: theme.accent, paddingVertical: 12 }]}>
                <Text style={styles.wsModalConfirmText}>
                  {wifiSyncLoading ? '⏳ Sincronizando...' : '📤 1. Enviar Cartões do App para o Site'}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity onPress={handleWifiPullFromSite} disabled={wifiSyncLoading} style={{ marginBottom: 14 }}>
              <View style={[styles.wsModalConfirm, { width: '100%', backgroundColor: theme.success, paddingVertical: 12 }]}>
                <Text style={styles.wsModalConfirmText}>
                  {wifiSyncLoading ? '⏳ Sincronizando...' : '📥 2. Receber Alterações e Imagens do Site'}
                </Text>
              </View>
            </TouchableOpacity>

            <View style={styles.wsModalActions}>
              <TouchableOpacity onPress={() => setWifiModalVisible(false)}>
                <Text style={styles.wsModalCancel}>Fechar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Exportação de Arquivo */}
      <Modal visible={exportModalVisible} transparent animationType="fade" onRequestClose={() => setExportModalVisible(false)}>
        <View style={styles.wsModalOverlay}>
          <View style={styles.wsModalBox}>
            <Text style={styles.wsModalTitle}>Exportar Cartões</Text>
            <Text style={{ color: theme.gray, fontSize: 13, marginBottom: 12 }}>
              Escolha o formato e o nome do arquivo que será exportado:
            </Text>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              <TouchableOpacity
                onPress={() => setExportFormat('json')}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: exportFormat === 'json' ? theme.accent : theme.border,
                  backgroundColor: exportFormat === 'json' ? theme.accentSoft : theme.card,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: theme.white, fontWeight: 'bold', fontSize: 13 }}>🌐 JSON (Web Studio)</Text>
                <Text style={{ color: theme.gray, fontSize: 10, marginTop: 2 }}>Preserva IDs e progresso</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setExportFormat('txt')}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: exportFormat === 'txt' ? theme.accent : theme.border,
                  backgroundColor: exportFormat === 'txt' ? theme.accentSoft : theme.card,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: theme.white, fontWeight: 'bold', fontSize: 13 }}>📄 TXT (#CONJUNTO)</Text>
                <Text style={{ color: theme.gray, fontSize: 10, marginTop: 2 }}>Apenas texto simples</Text>
              </TouchableOpacity>
            </View>

            <TextInput 
              style={styles.wsInput} 
              placeholder="Ex: meus_flashcards" 
              placeholderTextColor={theme.textSecondary}
              value={exportFileName} 
              onChangeText={setExportFileName} 
            />
            <View style={styles.wsModalActions}>
              <TouchableOpacity onPress={() => setExportModalVisible(false)}>
                <Text style={styles.wsModalCancel}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={executeFileExport}>
                <View style={styles.wsModalConfirm}>
                  <Text style={styles.wsModalConfirmText}>
                    Exportar {exportFormat === 'json' ? '.JSON' : '.TXT'}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Configuração de Vozes */}
      <Modal visible={voicesConfigModalVisible} transparent animationType="fade" onRequestClose={() => setVoicesConfigModalVisible(false)}>
        <View style={styles.wsModalOverlay}>
          <View style={[styles.wsModalBox, { maxHeight: '80%', width: '90%' }]}>
            <Text style={styles.wsModalTitle}>Configurar Vozes</Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, backgroundColor: theme.card, padding: 12, borderRadius: 8 }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ color: theme.white, fontSize: 14, fontWeight: 'bold' }}>Leitura Automática</Text>
                <Text style={{ color: theme.gray, fontSize: 12, marginTop: 4 }}>Ler automaticamente ao abrir ou virar os cards.</Text>
              </View>
              <Switch
                value={autoPlayAudio}
                onValueChange={handleSetAutoPlayAudio}
                trackColor={{ false: theme.border, true: theme.accent }}
                thumbColor={theme.appBarText}
              />
            </View>

            <Text style={{ color: theme.gray, fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
              Selecione o idioma abaixo para escolher a voz que será utilizada durante a leitura dos cards.
            </Text>

            <ScrollView style={{ marginTop: 8, marginBottom: 16 }}>
              {SUPPORTED_LANGUAGES.map(lang => (
                <View key={lang.code} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.sep }}>
                  <Text style={{ color: theme.white, fontSize: 15 }}>{lang.icon} {lang.name}</Text>
                  <TouchableOpacity
                    style={{ backgroundColor: theme.card, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6, maxWidth: 150 }}
                    onPress={() => {
                      setSelectedLang(lang.code);
                      setVoiceSelectionModalVisible(true);
                    }}
                  >
                    <Text style={{ color: theme.accent, fontSize: 13, textAlign: 'center', fontWeight: 'bold' }} numberOfLines={1}>
                      {preferredVoices?.[lang.code] ? (availableVoices.find(v => v.identifier === preferredVoices[lang.code])?.name || 'Personalizada') : 'Padrão'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>

            <View style={styles.wsModalActions}>
              <TouchableOpacity onPress={() => setVoicesConfigModalVisible(false)}>
                <View style={[styles.wsModalConfirm, { width: '100%', backgroundColor: theme.accent, minWidth: 100, alignItems: 'center' }]}>
                  <Text style={styles.wsModalConfirmText}>Concluir</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Seleção de Voz */}
      <Modal visible={voiceSelectionModalVisible} transparent animationType="fade" onRequestClose={() => setVoiceSelectionModalVisible(false)}>
        <View style={styles.wsModalOverlay}>
          <View style={styles.wsModalBox}>
            <Text style={styles.wsModalTitle}>Selecionar Voz</Text>
            <FlatList
              style={{ maxHeight: 300 }}
              data={availableVoices.filter(v => v.language.startsWith(selectedLang.split('-')[0]))}
              keyExtractor={(item) => item.identifier}
              renderItem={({ item }) => (
                <TouchableOpacity style={{ padding: 12, borderBottomWidth: 1, borderBottomColor: theme.sep, flexDirection: 'row', alignItems: 'center' }} onPress={() => {
                  handleSetPreferredVoice(selectedLang, item.identifier);
                  setVoiceSelectionModalVisible(false);
                }}>
                  <Text style={{ fontSize: 20, marginRight: 12 }}>{getVoiceEmoji(item.name)}</Text>
                  <Text style={{ color: theme.white, fontWeight: preferredVoices?.[selectedLang] === item.identifier ? 'bold' : 'normal', flex: 1 }}>
                    {item.name} ({item.quality})
                  </Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={{ color: theme.gray, textAlign: 'center', padding: 16 }}>Nenhuma voz encontrada.</Text>}
            />
            <TouchableOpacity style={{ padding: 12, marginTop: 8 }} onPress={() => {
              handleSetPreferredVoice(selectedLang, null);
              setVoiceSelectionModalVisible(false);
            }}>
              <Text style={{ color: theme.danger, textAlign: 'center' }}>Restaurar Padrão do Sistema</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ padding: 12, backgroundColor: theme.card, borderRadius: 8, marginTop: 8 }} onPress={() => setVoiceSelectionModalVisible(false)}>
              <Text style={{ color: theme.white, textAlign: 'center' }}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal de Temas da Tela */}
      <Modal visible={themeModalVisible} transparent animationType="fade" onRequestClose={() => setThemeModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: theme.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, width: '100%', borderRadius: 14, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: theme.white, marginBottom: 16 }}>Escolha um Tema</Text>
            
            <View style={{ gap: 10, marginBottom: 20 }}>
              {[
                { id: 'light', label: 'Default Claro' },
                { id: 'dark', label: 'Default Escuro' },
                { id: 'neon_vibrant', label: 'Neon Vibrant' },
                { id: 'earth_tones', label: 'Earth Tones' },
                { id: 'arctic_cool', label: 'Arctic Cool' },
                { id: 'pastel_dreams', label: 'Pastel Dreams' }
              ].map(t => (
                <TouchableOpacity 
                  key={t.id} 
                  style={{ 
                    flexDirection: 'row', alignItems: 'center', padding: 14, 
                    borderRadius: 10, borderWidth: 2, 
                    borderColor: themeName === t.id ? theme.accent : theme.border,
                    backgroundColor: getTheme(t.id).bg
                  }}
                  onPress={() => setAppTheme(t.id)}
                >
                  <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: getTheme(t.id).accent, marginRight: 12 }} />
                  <Text style={{ flex: 1, fontWeight: 'bold', color: theme.textPrimary }}>
                    {t.label}
                  </Text>
                  {themeName === t.id && <Text style={{ color: theme.blue, fontWeight: 'bold' }}>✓</Text>}
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity 
              style={{ backgroundColor: theme.appBar, paddingVertical: 14, borderRadius: 10, alignItems: 'center' }}
              onPress={() => setThemeModalVisible(false)}
            >
              <Text style={{ color: theme.appBarText, fontWeight: 'bold', fontSize: 16 }}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <MenuScreen
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        onMenuItemPress={(id) => {
          setMenuVisible(false);
          if (id === 'wifi_sync') setWifiModalVisible(true);
          if (id === 'import') handleImport();
          if (id === 'export_web_json') handleExportAllMD();
          if (id === 'statistics') navigation.navigate('Statistics');
          if (id === 'settings') navigation.navigate('Configuracoes');
          if (id === 'icon_size') {
            setTempIconSize(defaultIconSize || 80);
            setTempIconOffset(defaultIconOffset || 0);
            setIconSizeModalVisible(true);
          }
          if (id === 'text_size') {
            setTempTextSize(cardFontSize || 24);
            setTextSizeModalVisible(true);
          }
          if (id === 'voices') setVoicesConfigModalVisible(true);
          if (id === 'themes') setThemeModalVisible(true);
          if (id === 'help') setHelpModalVisible(true);
          if (id === 'stopwatch_config') setStopwatchModalVisible(true);
        }}
        isDark={isDark}
        toggleTheme={() => setIsDark(!isDark)}
        theme={theme}
      />

      {/* Modal de Tamanho do Texto */}
      <Modal visible={textSizeModalVisible} transparent animationType="fade" onRequestClose={() => setTextSizeModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: theme.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, width: '100%', borderRadius: 14, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: theme.white, marginBottom: 16 }}>Tamanho do Texto nos Cards</Text>
            
            {/* Card de Preview */}
            <View style={{ backgroundColor: theme.accentSoft, borderRadius: 12, padding: 20, minHeight: 120, justifyContent: 'center', alignItems: 'center', marginBottom: 20 }}>
              <Text style={{ fontSize: tempTextSize, color: theme.white, fontWeight: 'bold', textAlign: 'center' }}>
                Preview do Texto
              </Text>
            </View>
            
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 24 }}>
              <TouchableOpacity style={{ backgroundColor: theme.accentSoft, width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }} onPress={() => setTempTextSize(Math.max(12, tempTextSize - 2))}>
                <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.accent }}>-</Text>
              </TouchableOpacity>
              
              <Text style={{ fontSize: 20, color: theme.white, marginHorizontal: 20, fontWeight: 'bold' }}>{tempTextSize}pt</Text>
              
              <TouchableOpacity style={{ backgroundColor: theme.accentSoft, width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }} onPress={() => setTempTextSize(Math.min(60, tempTextSize + 2))}>
                <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.accent }}>+</Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity style={{ padding: 12 }} onPress={() => setTextSizeModalVisible(false)}>
                <Text style={{ color: theme.gray, fontWeight: 'bold' }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ backgroundColor: theme.appBar, minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 8 }} onPress={() => {
                updateSettings(0, tempTextSize, autoPlayAudio);
                setTextSizeModalVisible(false);
              }}>
                <Text style={{ color: theme.appBarText, fontWeight: 'bold' }}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={iconSizeModalVisible} transparent animationType="fade" onRequestClose={() => setIconSizeModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: theme.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, width: '100%', borderRadius: 14, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: theme.white, marginBottom: 16 }}>Tamanho padrão do ícone</Text>

            <View style={{ backgroundColor: theme.accentSoft, borderRadius: 12, padding: 20, minHeight: 160, justifyContent: 'center', alignItems: 'center', marginBottom: 20 }}>
              <Text style={{ fontSize: tempIconSize, color: theme.white, fontWeight: 'bold', textAlign: 'center' }}>✨</Text>
              <Text style={{ color: theme.white, marginTop: 12 }}>Tamanho atual: {tempIconSize}</Text>
              <Text style={{ color: theme.white, marginTop: 4 }}>Posição vertical: {tempIconOffset}</Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <TouchableOpacity style={{ backgroundColor: theme.accentSoft, width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }} onPress={() => setTempIconSize(Math.max(24, tempIconSize - 8))}>
                <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.accent }}>-</Text>
              </TouchableOpacity>
              
              <Text style={{ fontSize: 20, color: theme.white, marginHorizontal: 20, fontWeight: 'bold' }}>{tempIconSize}</Text>
              
              <TouchableOpacity style={{ backgroundColor: theme.accentSoft, width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }} onPress={() => setTempIconSize(Math.min(120, tempIconSize + 8))}>
                <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.accent }}>+</Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 24 }}>
              <TouchableOpacity style={{ backgroundColor: theme.accentSoft, width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }} onPress={() => setTempIconOffset(Math.max(-40, tempIconOffset - 4))}>
                <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.accent }}>↑</Text>
              </TouchableOpacity>
              <Text style={{ fontSize: 20, color: theme.white, marginHorizontal: 20, fontWeight: 'bold' }}>{tempIconOffset}</Text>
              <TouchableOpacity style={{ backgroundColor: theme.accentSoft, width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }} onPress={() => setTempIconOffset(Math.min(40, tempIconOffset + 4))}>
                <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.accent }}>↓</Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity style={{ padding: 12 }} onPress={() => setIconSizeModalVisible(false)}>
                <Text style={{ color: theme.gray, fontWeight: 'bold' }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ backgroundColor: theme.appBar, minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 8 }} onPress={() => {
                handleSetDefaultIconSize(tempIconSize);
                handleSetDefaultIconOffset(tempIconOffset);
                setIconSizeModalVisible(false);
              }}>
                <Text style={{ color: theme.appBarText, fontWeight: 'bold' }}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Ajuda / Tutorial */}
      <Modal visible={helpModalVisible} transparent animationType="slide" onRequestClose={() => setHelpModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: theme.overlay }}>
          <View style={{ flex: 1, marginTop: 48, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: theme.bg, overflow: 'hidden' }}>
            {/* Header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: theme.sep }}>
              <Text style={{ fontSize: 20, fontWeight: 'bold', color: theme.white }}>📖 Como usar o App</Text>
              <TouchableOpacity onPress={() => setHelpModalVisible(false)} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center' }}>
                <Text style={{ color: theme.white, fontSize: 18, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
              {/* Intro */}
              <View style={{ backgroundColor: theme.appBar, borderRadius: 14, padding: 20, marginBottom: 24 }}>
                <Text style={{ color: theme.appBarText, fontSize: 16, fontWeight: '600', lineHeight: 24 }}>Bem-vindo ao seu app de Flashcards! Aqui você cria conjuntos de cartões para estudar usando repetição espaçada. Veja abaixo todas as funcionalidades:</Text>
              </View>

              {/* Seção 1 - Conjuntos */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>📚</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Conjuntos (Decks)</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>São as pastas que organizam seus cartões por tema. Toque em <Text style={{ color: theme.blue, fontWeight: '600' }}>"+ CRIAR CONJUNTO"</Text> na parte inferior da tela para criar um novo. Toque em um conjunto para ver seus cartões.</Text>
              </View>

              {/* Seção 2 - Cartões */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🃏</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Cartões (Flashcards)</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Cada cartão tem uma <Text style={{ color: theme.white, fontWeight: '600' }}>frente</Text> (pergunta) e um <Text style={{ color: theme.white, fontWeight: '600' }}>verso</Text> (resposta). Dentro de um conjunto, use o menu <Text style={{ color: theme.blue }}>⋮</Text> para adicionar, editar ou excluir cartões.</Text>
              </View>

              {/* Seção 3 - Pesquisa */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🔍</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Barra de Pesquisa</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Use a barra no topo para pesquisar <Text style={{ color: theme.white, fontWeight: '600' }}>conjuntos pelo nome</Text> ou <Text style={{ color: theme.white, fontWeight: '600' }}>cartões pelo conteúdo</Text>. Ao encontrar um cartão, toque nele para ir direto ao conjunto.</Text>
              </View>

              {/* Seção 4 - Revisão */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🔄</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Revisão</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Toque em <Text style={{ color: theme.blue, fontWeight: '600' }}>REVISÃO</Text> para revisar cartões pendentes. Durante a revisão, classifique cada cartão como Fácil, Bom, Difícil ou Errei para ajustar a repetição espaçada.</Text>
              </View>

              {/* Seção 5 - Prática */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🏋️</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Prática</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>O modo <Text style={{ color: theme.blue, fontWeight: '600' }}>PRÁTICA</Text> permite estudar cartões livremente sem afetar o agendamento de repetição espaçada. Ideal para revisar antes de provas.</Text>
              </View>

              {/* Seção 6 - Ciclo de Estudo */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>📚</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Ciclo de Estudo</Text>
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>O botão <Text style={{ color: theme.accent, fontWeight: '600' }}>CICLO</Text> monta automaticamente uma sessão otimizada misturando cartões atrasados, obrigatórios, erros anteriores e importantes. Configure as quantidades em <Text style={{ color: theme.accent }}>Configurações</Text>.</Text>
              </View>

              {/* Seção 7 - Meta Diária */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🎯</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Meta Diária</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>A barra de progresso mostra quantos cartões você revisou hoje vs. sua meta. Toque no ícone <Text style={{ color: theme.white }}>⋮</Text> ao lado para ajustar sua meta diária.</Text>
              </View>

              {/* Seção 8 - Importar */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>📥</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Importar Conjuntos</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Abra o menu lateral <Text style={{ color: theme.white }}>☰</Text> e toque em <Text style={{ color: theme.blue, fontWeight: '600' }}>Importar</Text> para adicionar conjuntos a partir de arquivos de texto formatados.</Text>
              </View>

              {/* Seção 9 - Duplicatas */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🔁</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Detectar Duplicatas</Text>
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Toque em <Text style={{ color: theme.warning, fontWeight: '600' }}>DUPLICATAS</Text> para encontrar e remover cartões repetidos nos seus conjuntos.</Text>
              </View>

              {/* Seção 10 - Estatísticas */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>📊</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Estatísticas</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Acesse pelo menu lateral para ver gráficos de desempenho, total de cartões estudados e sua evolução ao longo do tempo.</Text>
              </View>

              {/* Seção 11 - Vozes */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🗣️</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Vozes e Áudio</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Configure vozes diferentes para cada idioma em <Text style={{ color: theme.blue, fontWeight: '600' }}>Configurar Vozes</Text> no menu lateral. O app lê os cartões em voz alta automaticamente durante a revisão.</Text>
              </View>

              {/* Seção 12 - Tema */}
              <View style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                    <Text style={{ fontSize: 20 }}>🌙</Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: 'bold', color: theme.white }}>Tema Claro / Escuro</Text>
                </View>
                <Text style={{ color: theme.gray, fontSize: 14, lineHeight: 22, marginLeft: 52 }}>Alterne entre tema claro e escuro no menu lateral para maior conforto visual.</Text>
              </View>
            </ScrollView>

            {/* Footer */}
            <TouchableOpacity
              style={{ backgroundColor: theme.blue, margin: 20, paddingVertical: 16, borderRadius: 12, alignItems: 'center' }}
              onPress={() => setHelpModalVisible(false)}
            >
              <Text style={{ color: theme.appBarText, fontSize: 16, fontWeight: 'bold' }}>Entendi! 👍</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal de Configuração do Cronômetro */}
      <Modal visible={stopwatchModalVisible} transparent animationType="fade" onRequestClose={() => setStopwatchModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: theme.overlay, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, width: '100%', borderRadius: 14, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: theme.white, marginBottom: 16 }}>Configuração do Cronômetro</Text>
            
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <Text style={{ fontSize: 16, color: theme.white }}>Exibir Cronômetro na Revisão/Ciclo</Text>
              <Switch
                value={showStopwatch}
                onValueChange={setShowStopwatch}
                trackColor={{ false: theme.border, true: theme.accent }}
                thumbColor={theme.appBarText}
              />
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <TouchableOpacity style={{ backgroundColor: theme.appBar, minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 8 }} onPress={() => setStopwatchModalVisible(false)}>
                <Text style={{ color: theme.appBarText, fontWeight: 'bold' }}>Fechar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const DeckListScreenWrapper = (props) => {
  const { data: decks } = useLiveQuery(db.select().from(sets).orderBy(asc(sets.priority), asc(sets.title)));

  // Agregação Otimizada: Em vez de carregar todos os potenciais cartões (full scan), 
  // agrupamos no lado do banco valendo-se do índice idx_cards_set_id
  const { data: deckStats } = useLiveQuery(
    db.select({
      setId: cards.set_id,
      total: sql`count(${cards.id})`.mapWith(Number),
      memorized: sql`sum(CASE WHEN ${cards.difficultyStatus} IN ('good', 'easy') THEN 1 ELSE 0 END)`.mapWith(Number),
      errors: sql`sum(CASE WHEN ${cards.difficultyStatus} = 'hard' THEN 1 ELSE 0 END)`.mapWith(Number)
    }).from(cards).groupBy(cards.set_id)
  );

  // Soma total baseada nas agregações
  const totalCardsCount = (deckStats || []).reduce((acc, curr) => acc + (curr.total || 0), 0);

  return <DeckListScreen decks={decks || []} totalCardsCount={totalCardsCount} deckStats={deckStats || []} {...props} />;
};

export default DeckListScreenWrapper;
