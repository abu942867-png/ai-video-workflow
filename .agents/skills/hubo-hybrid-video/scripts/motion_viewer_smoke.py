"""Exercise the offline viewer in an isolated headless session, without a profile or OS clipboard."""

from pathlib import Path
from time import monotonic


def verify_viewer(index: Path, executable: Path):
    if not executable.is_file():
        raise ValueError(f"找不到无头浏览器 {executable}")
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError as exc:
        raise ValueError(
            "仅页面交互测试需要 Python playwright。常规检查可省略 --browser-executable。"
        ) from exc

    errors = []
    try:
        with sync_playwright() as driver:
            # Test the format switch deterministically without depending on the host GPU's VP9 driver.
            browser = driver.chromium.launch(executable_path=str(executable.resolve()), headless=True,
                                             args=["--disable-accelerated-video-decode"])
            try:
                page = browser.new_page(viewport={"width": 1366, "height": 850}, offline=True)
                page.on("pageerror", lambda exc: errors.append(str(exc)))
                page.set_default_timeout(8000)
                page.goto(index.resolve().as_uri())
                exercise(page)
                if errors:
                    raise ValueError("页面脚本异常 " + " / ".join(errors))
            finally:
                browser.close()
    except Error as exc:
        raise ValueError(f"离线页面交互测试失败 {exc}") from exc
    print(
        "卡片点播、悬停、暂停续播、双格式切换、兼容播放、代码取用、同步播放、快速定位、逐帧和不同片长对照通过。复制使用隔离替身。"
    )


def exercise(page):
    # The page blocks eval. Run explicit functions and poll real media state rather than sleeping for a clip.
    def expect(script, label, timeout=0):
        deadline = monotonic() + timeout
        while not page.evaluate(script):
            if monotonic() >= deadline:
                raise ValueError(f"动效浏览器未通过 {label}")
            page.wait_for_timeout(40)

    # A quick click can leave a thumbnail's delayed pointerenter pending above the fold.
    page.set_viewport_size({"width": 1700, "height": 1100})
    page.locator(".card").nth(1).click()
    expect(
        """()=>{const v=document.querySelector('#demo')
            return !v.paused && v.currentTime>0.55 && !document.querySelector('.frame video')
        }""",
        "点击卡片后主画面持续播放",
        4,
    )
    page.locator(".card").first.hover()
    expect(
        "()=>document.querySelector('#demo').currentTime>1.15 && !document.querySelector('#demo').paused",
        "经过其他缩略图不会暂停主画面",
        4,
    )
    page.click("#demoPlay")
    expect(
        "()=>document.querySelector('#demo').paused && document.querySelector('#demoPlay').textContent.includes('播放')",
        "手动暂停",
        2,
    )
    if page.evaluate(
        "matchMedia('(hover: hover)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches"
    ):
        page.locator(".card").first.hover()
        expect(
            "()=>document.querySelector('.frame video')?.currentTime>0.1 && document.querySelector('#demo').paused",
            "暂停时仍能预览缩略图",
            4,
        )
    page.click("#demoPlay")
    expect(
        """()=>{const v=document.querySelector('#demo')
            return !v.paused && v.currentTime>1.4 && document.querySelector('#demoPlay').textContent.includes('暂停')
        }""",
        "继续播放",
        4,
    )
    page.set_viewport_size({"width": 1366, "height": 850})
    page.emulate_media(reduced_motion="reduce")
    page.reload()
    page.locator(".card").first.click()
    expect("()=>document.querySelector('#demo').currentTime>0.1", "减少动态效果下主动点播", 4)
    page.emulate_media(reduced_motion="no-preference")
    page.reload()
    page.evaluate("""() => {
        Object.defineProperty(navigator, 'clipboard', {value:{writeText:async text=>window.copied=text}})
        window.pair=()=>[...document.querySelectorAll('#content video')]
        window.seek=f=>{
            const slider=document.querySelector('#scrubber')
            slider.value=f
            slider.dispatchEvent(new Event('input'))
        }
    }""")
    # Simulate the reported failure after duration and first picture are already available.
    page.fill("#query", "Citrus")
    page.click("#demoPlay")
    expect(
        """()=>{const v=document.querySelector('#demo')
            return v.currentSrc.endsWith('/Citrus.mp4') && v.duration===5 && v.currentTime>0.3
        }""",
        "橙子 MP4 起播",
        6,
    )
    inject_error = """()=>{
        const v=document.querySelector('#demo')
        window.interrupted=v.currentTime
        Object.defineProperty(v,'error',{configurable:true,value:{code:3}})
        try { v.pause(); v.dispatchEvent(new Event('error')) }
        finally { delete v.error }
    }"""
    page.evaluate(inject_error)
    expect(
        """()=>{const v=document.querySelector('#demo')
            return v.currentSrc.endsWith('/Citrus.webm') && !v.paused && v.currentTime>window.interrupted+0.12
        }""",
        "解码中断后自动切换 WebM",
        6,
    )
    page.evaluate(inject_error)
    expect(
        """()=>{const canvas=document.querySelector('#frameDemo')
            return !canvas.hidden && canvas.width===512 && Number(document.querySelector('#frameSeek').value)>
                Math.floor(window.interrupted*30)+3
        }""",
        "双路解码中断后自动续播帧图",
        8,
    )
    page.click("#demoPlay")
    page.evaluate("""()=>{const el=document.querySelector('#frameSeek')
        el.value=80;el.dispatchEvent(new Event('input'))
    }""")
    page.click("#useFrames")
    expect(
        """()=>{const v=document.querySelector('#demo')
            return v.currentSrc.endsWith('.mp4') && !v.paused && v.currentTime>=80/30
        }""",
        "从兼容模式切回同一进度",
        6,
    )
    page.fill("#query", "Relay")
    page.click('[data-code="Relay"]')
    page.click('[data-copy="snippet"]')
    expect("()=>window.copied?.includes('RunLengthRelay')", "复制示例")
    page.click('[data-copy="cmd"]')
    expect("()=>window.copied?.includes('--id Relay')", "取用命令")
    page.click("#dismiss")
    page.goto(page.url + "#compare")
    expect("()=>pair().length===2 && pair().every(v=>v.readyState>=2)", "默认双片加载", 10)
    page.locator(".compareMovie").first.click()
    expect("()=>pair().every(v=>!v.paused && v.currentTime>0.08)", "点画面起播", 8)
    # Reproduce a seek and restart before the browser processes the old pause event.
    page.evaluate("()=>{ seek(54); document.querySelector('#both').click() }")
    expect("()=>pair().every(v=>!v.paused && v.currentTime>1.9)", "快速拖动后继续播放", 8)
    page.evaluate("()=>{ for(const f of [13,75,9,37]) seek(f); document.querySelector('#oneAhead').click() }")
    expect("()=>pair().every(v=>v.paused && !v.seeking && Math.abs(v.currentTime-38/30)<0.01)", "逐帧同步", 8)
    page.set_viewport_size({"width": 390, "height": 910})
    expect(
        """()=>['#detail','#content','.scrub'].every(s=>{
            const el=document.querySelector(s)
            return el.scrollWidth<=el.clientWidth
        })""",
        "窄屏对照",
    )
    page.locator(".pairSelect").first.select_option("Cues")
    expect("()=>pair().length===2 && pair().every(v=>v.readyState>=2)", "自选不同片长", 8)
    page.evaluate("""()=>{
        const [short,long]=pair()
        if(long.duration-short.duration<0.5) throw Error('需要一长一短两段')
        seek(Math.floor((long.duration-0.4)*30))
        document.querySelector('#both').click()
    }""")
    expect(
        """()=>{const [short,long]=pair()
            return long.ended && short.paused && Math.abs(short.duration-short.currentTime-1/30)<0.01
        }""",
        "短片停在末帧而长片继续",
        8,
    )
    page.click("#rewind")
    expect("()=>pair().every(v=>v.paused && !v.seeking && v.currentTime<0.01)", "两段回到首帧", 8)
    page.click("#pairMode")
    expect(
        """()=>[...document.querySelectorAll('#content canvas')].every(c=>!c.hidden && c.width===512)
            && Number(document.querySelector('#scrubber').value)>5""",
        "兼容双片共用进度",
        8,
    )
    page.evaluate("()=>seek(75)")
    page.click("#oneAhead")
    expect(
        "()=>document.querySelector('#scrubber').value==='76' && document.querySelector('#both').textContent==='同步播放'",
        "兼容双片暂停逐帧",
        3,
    )
