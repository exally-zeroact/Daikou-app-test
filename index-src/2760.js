      if (typeof DaikomeABConfig !== 'undefined') {
        try {
          // 遠くの 設定の 口は 無い（割り当ては 端末の 中の hash だけ）
          var __abPromise = DaikomeABConfig.initABConfig({});
          if (__abPromise && typeof __abPromise.catch === 'function') {
            __abPromise.catch(function (e) {
              console.warn('[ABConfig] init failed:', e.message);
            });
          }
        } catch (e) {
          console.warn('[ABConfig] init error:', e.message);
        }
      }
