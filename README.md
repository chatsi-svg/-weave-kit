# Weave Kit

SillyTavern의 개인 채팅에서 캐릭터 시트와 분리 정보를 슬롯별로 관리합니다. 설정에서 **위브키트 사용하기**를 켜고 채팅 입력창의 **마법봉 → Weave Kit**에서 엽니다. 처음 열린 채팅은 슬롯 미연결 상태입니다.

## 설치

### 전체 사용자용 설치

1. SillyTavern 관리자 계정에서 **확장 → 확장 설치**를 열고, 저장소 주소를 입력한 뒤 **전체 사용자용**으로 설치하세요.

   ```text
   https://github.com/chatsi-svg/-weave-kit.git
   ```

2. **SillyTavern 설치 폴더**에서 다음 명령을 한 번 실행하세요. Windows PowerShell, macOS, Linux(Oracle Cloud 포함), Android Termux에서 같은 명령을 사용합니다.

   ```sh
   node ./public/scripts/extensions/third-party/-weave-kit/install.mjs .
   ```

3. 서버의 `config.yaml`에서 `enableServerPlugins: true`를 확인한 뒤 **서버를 재시작**하고 브라우저를 새로고침하세요. 각 사용자는 확장 설정에서 **위브키트 사용하기**를 켜면 됩니다. 캐시트와 슬롯은 로그인한 사용자별로 저장됩니다.

이미 **개인용**으로 설치했다면 2단계에서 설치 화면에 표시된 개인 확장 폴더의 `install.mjs`를 지정하세요. 마지막 인수인 점(`.`)은 현재 SillyTavern 설치 폴더를 뜻합니다.

### 터미널에서 처음부터 설치하는 경우

아래는 확장 메뉴 대신 터미널에서 UI 확장과 서버 플러그인을 함께 설치하는 방법입니다. 위 단계를 완료했다면 여기까지 설치가 끝났습니다.

### Android · Termux

```sh
git clone https://github.com/chatsi-svg/-weave-kit.git ../Weave-Kit
node ../Weave-Kit/install.mjs .
```

### Oracle Cloud · Linux

서버에 SSH로 접속해 SillyTavern을 실행하는 계정으로 설치합니다. 컨테이너 배포라면 변경한 설치 파일과 사용자 데이터가 재배포 후에도 유지되는 환경에서 실행하세요.

```sh
git clone https://github.com/chatsi-svg/-weave-kit.git ../Weave-Kit
node ../Weave-Kit/install.mjs .
```

### Windows · PowerShell

```powershell
git clone https://github.com/chatsi-svg/-weave-kit.git ..\Weave-Kit
node ..\Weave-Kit\install.mjs .
```

### macOS · 터미널

```sh
git clone https://github.com/chatsi-svg/-weave-kit.git ../Weave-Kit
node ../Weave-Kit/install.mjs .
```

네 환경 모두 `config.yaml`에서 `enableServerPlugins: true`를 확인하고 평소 방식으로 서버를 재시작합니다. Windows 기반 1.19.0 설치본에서 브라우저와 서버 연동을 검증했습니다. 다른 운영체제에서는 동일한 Node 설치기를 사용하며 기기별 실측은 진행하지 않았습니다.

### 설치기가 바꾸는 파일

- UI 파일을 `public/scripts/extensions/third-party/weave-kit/`에 복사합니다.
- 저장 플러그인을 `plugins/weave-kit/`에 복사합니다.
- `public/script.js`에서 `getCharacterCardFieldsLazy`가 캐시트를 읽는 지점에 작은 연동 코드를 적용합니다. 지원하는 코드 구조인지 먼저 확인합니다. 슬롯이 적용될 때만 읽기용 사본을 만들어 여섯 필드를 바꿉니다. SillyTavern 업데이트로 이 연동 코드가 사라지면 설치기를 다시 실행하세요. 본체 파일에 로컬 변경이 생기므로 Git으로 본체를 업데이트할 때 이 변경을 확인하세요.

## 적용 조건과 원본

프리셋 이름과 버전은 검사하지 않습니다. 사용 설정이 켜져 있고 개인 채팅에 슬롯이 연결되어 있으며, Chat Completion의 활성 프롬프트에 지원하는 Outlet 호출이 하나 이상 있어야 슬롯을 적용합니다. 슬롯의 왼쪽 캐시트 여섯 필드를 읽고, 오른쪽 분리 정보는 일치하는 Outlet에만 전달합니다.

| 분리 정보 | 호출 |
|---|---|
| 성격 | `{{outlet::per}}` |
| 킨크 | `{{outlet::kink}}` |
| NPC | `{{outlet::NPC}}` |

예를 들어 활성 프롬프트에 `{{outlet::NPC}}`만 있으면 슬롯 캐시트와 NPC 항목만 사용합니다. 매칭이 없거나 사용 설정을 끄면 기본 캐시트와 일반 로어북이 사용됩니다. 직접 적힌 Outlet 호출을 기준으로 검사하며 동적으로 조립한 매크로는 지원 범위 밖입니다. 그룹 채팅은 기본 동작을 따릅니다.

원본 카드 편집창에는 원래 내용이 보입니다. 기존 캐릭터·채팅·전역 로어북의 파일과 연결은 유지됩니다. 분리 정보는 생성 중 World Info 엔진에 전달되며 로어북 목록에 새 파일을 만들지 않습니다. 동일한 내용을 기존 분리용 로어북에도 남겨 두었다면 두 곳 모두 활성화될 수 있습니다.

## 편집과 저장

- 새 슬롯은 최초 관리 시점에 백업한 여섯 캐시트 필드로 시작합니다. 초기화는 선택한 슬롯의 필드와 분리 정보만 복원합니다.
- **불러오기**는 출처 캐릭터와 슬롯을 골라 현재 캐릭터에 독립적인 새 슬롯을 만듭니다. 캐릭터마다 하나의 원본 백업을 유지합니다.
- **삭제**는 현재 슬롯과 그 슬롯에 묶인 채팅 연결을 서버 파일에서도 제거합니다. 다른 슬롯과 최초 원본 백업은 유지됩니다.
- 선택한 문장은 이동 팝업에서 항목과 위치를 골라 옮길 수 있습니다. PC에서는 펼쳐진 항목으로 직접 끌어 놓을 수도 있습니다.
- 번역 아이콘은 현재 필드를 실리태번의 Google 번역 경로로 보내고 읽기 전용 번역을 표시합니다. 번역을 쓰려면 서버가 번역 서비스에 접속할 수 있어야 합니다.

## 백업과 복원

오른쪽 위 다운로드 아이콘을 누르면 현재 사용자의 전체 키트 백업 ZIP을 받습니다. ZIP 안의 `weave-kit/` 폴더를 새 서버의 `data/<사용자>/`에 넣으세요. 결과는 `data/<사용자>/weave-kit/<캐릭터 식별자>/state.json`입니다. 한 파일에 버전, 원본 필드, 슬롯, 채팅 연결을 함께 기록해 슬롯 삭제와 연결 정리가 같이 저장됩니다. 같은 서버의 같은 계정에서는 이 파일을 공유합니다.

기존 데이터에 복원할 때는 먼저 현재 폴더를 백업하세요. 캐릭터 카드·일반 로어북·채팅 기록은 실리태번의 사용자 데이터 백업으로 옮깁니다. 새 서버에서도 같은 카드 파일명과 채팅 이름을 유지하면 연결을 다시 사용할 수 있습니다. 실리태번 UI를 통한 캐릭터 이름 변경은 저장 플러그인이 추적합니다.
