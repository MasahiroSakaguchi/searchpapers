const ONE_MONTH_AGO = new Date();
ONE_MONTH_AGO.setMonth(ONE_MONTH_AGO.getMonth() - 1);

async function searchPapers() {
    const query = document.getElementById('searchInput').value.trim();
    if (!query) return;

    document.getElementById('list-rel').innerHTML = '';
    document.getElementById('list-new').innerHTML = '';
    document.getElementById('loader-rel').style.display = 'block';
    document.getElementById('loader-new').style.display = 'block';
    document.getElementById('searchBtn').disabled = true;

    try {
        await Promise.all([fetchRelevance(query), fetchNewest(query)]);
    } catch (error) {
        console.error(error);
        alert("エラーが発生しました。");
    } finally {
        document.getElementById('loader-rel').style.display = 'none';
        document.getElementById('loader-new').style.display = 'none';
        document.getElementById('searchBtn').disabled = false;
    }
}

// --- データ取得ロジック (v1と同じフロー) ---
async function fetchRelevance(query) {
    const alexUrl = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&sort=relevance_score:desc&per_page=10`;
    const ciniiUrl = `https://cir.nii.ac.jp/opensearch/all?q=${encodeURIComponent(query)}&format=json&count=10&sortorder=1`;

    const [alexData, ciniiData] = await Promise.all([
        fetch(alexUrl).then(r => r.json()).catch(() => ({ results: [] })),
        fetch(ciniiUrl).then(r => r.json()).catch(() => ({ items: [] }))
    ]);

    const alexResults = (alexData.results || []).map(item => formatOpenAlex(item));
    const ciniiResults = (ciniiData.items || []).map(item => formatCiNii(item));

    renderList('list-rel', mergeLists(ciniiResults, alexResults));
}

async function fetchNewest(query) {
    const lastMonthStr = ONE_MONTH_AGO.toISOString().split('T')[0];
    const alexUrl = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&filter=from_publication_date:${lastMonthStr}&sort=publication_date:desc&per_page=10`;
    const ciniiUrl = `https://cir.nii.ac.jp/opensearch/all?q=${encodeURIComponent(query)}&format=json&count=20&sortorder=0`;

    const [alexData, ciniiData] = await Promise.all([
        fetch(alexUrl).then(r => r.json()).catch(() => ({ results: [] })),
        fetch(ciniiUrl).then(r => r.json()).catch(() => ({ items: [] }))
    ]);

    const alexResults = (alexData.results || []).map(item => formatOpenAlex(item));
    const ciniiResults = (ciniiData.items || [])
        .filter(item => {
            const d = item["prism:publicationDate"];
            return d && new Date(d) >= ONE_MONTH_AGO;
        })
        .map(item => formatCiNii(item));

    const merged = [...ciniiResults, ...alexResults].sort((a, b) => new Date(b.date) - new Date(a.date));

    if (merged.length === 0) {
        document.getElementById('list-new').innerHTML = '<p style="color:#666">直近1ヶ月以内の論文は見つかりませんでした。</p>';
    } else {
        renderList('list-new', merged);
    }
}

// --- データ整形 (要約取得を追加) ---

// OpenAlexの転置インデックスを文章に戻す関数
function reconstructAbstract(invertedIndex) {
    if (!invertedIndex) return null;
    const maxIndex = Math.max(...Object.values(invertedIndex).flat());
    const textArray = new Array(maxIndex + 1);

    for (const [word, positions] of Object.entries(invertedIndex)) {
        positions.forEach(pos => {
            textArray[pos] = word;
        });
    }
    return textArray.join(" ");
}

function formatOpenAlex(item) {
    const author = item.authorships && item.authorships.length > 0
        ? item.authorships[0].author.display_name + (item.authorships.length > 1 ? " et al." : "")
        : "Unknown Author";

    // 要約の復元
    const abstractText = reconstructAbstract(item.abstract_inverted_index);

    return {
        source: 'OpenAlex',
        title: item.title,
        url: item.doi || item.id,
        author: author,
        date: item.publication_date,
        abstract: abstractText, // 要約を追加
        cssClass: 'alex'
    };
}

function formatCiNii(item) {
    let creators = item["dc:creator"];
    if (Array.isArray(creators)) creators = creators.join(", ");

    // CiNiiの要約 (description) の取得
    // 時々配列で返ってくるため結合する
    let description = item["description"] || item["cinii:description"] || item["dc:description"];
    if (Array.isArray(description)) description = description.join("\n");

    return {
        source: 'CiNii',
        title: item.title,
        url: item["@id"] || item.link["@id"],
        author: creators || "著者不明",
        date: item["prism:publicationDate"] || "不明",
        abstract: description, // 要約を追加
        cssClass: 'cinii'
    };
}

function mergeLists(arr1, arr2) {
    const result = [];
    const maxLength = Math.max(arr1.length, arr2.length);
    for (let i = 0; i < maxLength; i++) {
        if (i < arr1.length) result.push(arr1[i]);
        if (i < arr2.length) result.push(arr2[i]);
    }
    return result;
}

// --- UI描画 (トグルボタン機能を追加) ---
function renderList(elementId, items) {
    const container = document.getElementById(elementId);
    items.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'paper-card';

        // ユニークIDを作成（開閉操作のため）
        const summaryId = `${elementId}-sum-${index}`;

        // 要約がある場合のみボタンを表示
        const summaryButtonHtml = item.abstract
            ? `<button class="summary-toggle" onclick="toggleSummary('${summaryId}')">要約を見る</button>`
            : `<span style="font-size:0.8rem; color:#ccc;">要約なし</span>`;

        const summaryContentHtml = item.abstract
            ? `<div id="${summaryId}" class="summary-text">${item.abstract}</div>`
            : ``;

        card.innerHTML = `
            <a href="${item.url}" target="_blank" class="paper-title">${item.title}</a>
            <div class="meta-info">
                <span class="badge ${item.cssClass}">${item.source}</span>
                <span>${item.date}</span> | <span>${item.author}</span>
            </div>
            ${summaryButtonHtml}
            ${summaryContentHtml}
        `;
        container.appendChild(card);
    });
}

// 要約の開閉関数
function toggleSummary(id) {
    const el = document.getElementById(id);
    if (el.style.display === "block") {
        el.style.display = "none";
    } else {
        el.style.display = "block";
    }
}
