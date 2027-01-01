  // ★★読めて いない 時の 訳★★ 2026-12-27 J100（空＝読めた）
  //   読み込み中＝REP は 前の 期の まま／読めない＝抜けた 計算。どちらも 額・人数・「ありません」を 出すと 嘘に なる
  function yomeTome() {
    if (LP_YOMICHU) return '読み込み中…';
    if (DKSession.loadFailed(LOAD))
      return '読めない 記録が あるので 出せません。上の「もう一度読む」を 押してください。';
    return '';
  }
