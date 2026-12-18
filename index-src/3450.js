      import('./supabase/functions/dk-sync-jobs/meisai-row.js')
        .then(function (m) {
          window.DKMeisaiRow = { torikeshiZaseki: m.torikeshiZaseki };
        })
        .catch(function () {
          /* 読めない＝job-sync が 生きた 代行だけの 番号で 送る */
        });
